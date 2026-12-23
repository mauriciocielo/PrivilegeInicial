'use client';

import { useState, useMemo, useCallback } from 'react';
import type { NfsE, Empresa } from '../lib/store';
import { fmt } from '../lib/reports';
import { askClaude } from '../lib/claude-client';
import MarkdownLeve from './ui/MarkdownLeve';
import type { NfseConfigResposta } from './NfseConfigModal';
import {
  Sparkles, AlertTriangle, CheckCircle2, TrendingUp, TrendingDown,
  Building2, ReceiptText, Coins, ShieldCheck, FileWarning, RefreshCw,
  ChevronDown, ChevronUp, ArrowRight, BrainCircuit, Lightbulb, type LucideIcon
} from 'lucide-react';

export interface NfseInsightItem {
  id: string;
  tipo: 'positivo' | 'alerta' | 'perigo' | 'estrategico';
  titulo: string;
  descricao: string;
  icone: LucideIcon;
  badge?: string;
  acaoRotulo?: string;
  aoClicarAcao?: () => void;
}

interface NfseInsightsProps {
  notas: NfsE[];
  empresa: Empresa | null;
  config: NfseConfigResposta | null;
  papelFiltro: 'prestadas' | 'tomadas';
  mesFiltro?: string;
  onFiltrarRascunhos?: () => void;
  onFiltrarTomadas?: () => void;
  onFiltrarPrestadas?: () => void;
  onBuscarTomador?: (termo: string) => void;
  onAbrirConfig?: () => void;
  onAbrirCopilot?: () => void;
}

export default function NfseInsights({
  notas,
  empresa,
  config,
  papelFiltro,
  mesFiltro,
  onFiltrarRascunhos,
  onFiltrarTomadas,
  onFiltrarPrestadas,
  onBuscarTomador,
  onAbrirConfig,
  onAbrirCopilot,
}: NfseInsightsProps) {
  const [expandido, setExpandido] = useState(false);
  const [analiseIaGerada, setAnaliseIaGerada] = useState<string | null>(null);
  const [gerandoIa, setGerandoIa] = useState(false);

  // 1. Geração determinística de insights instantâneos a partir dos dados da empresa
  const insightsDeterministas = useMemo<NfseInsightItem[]>(() => {
    const list: NfseInsightItem[] = [];
    if (!empresa) return list;

    const cnpjEmpresaLimpo = (empresa.cnpj || '').replace(/\D/g, '');

    // Separação em prestadas (emitidas) e tomadas (recebidas)
    const notasPrestadas = notas.filter(n => {
      const cnpjPrestador = (n.prestadorCnpj || '').replace(/\D/g, '');
      return n.status !== 'rascunho' && cnpjPrestador === cnpjEmpresaLimpo;
    });

    const notasRascunho = notas.filter(n => n.status === 'rascunho');

    const notasTomadas = notas.filter(n => {
      const cnpjPrestador = (n.prestadorCnpj || '').replace(/\D/g, '');
      return n.status !== 'rascunho' && cnpjPrestador && cnpjPrestador !== cnpjEmpresaLimpo;
    });

    const totalFaturado = notasPrestadas.reduce((acc, n) => acc + (n.valorServicos || 0), 0);
    const totalTomado = notasTomadas.reduce((acc, n) => acc + (n.valorServicos || 0), 0);

    // REGRA 1: Rascunhos aguardando emissão oficial
    if (notasRascunho.length > 0) {
      const totalRascunho = notasRascunho.reduce((acc, n) => acc + (n.valorServicos || 0), 0);
      list.push({
        id: 'rascunhos_pendentes',
        tipo: 'alerta',
        icone: FileWarning,
        titulo: `${notasRascunho.length} Rascunho(s) Aguardando Transmissão`,
        descricao: `Existem ${fmt.currency(totalRascunho)} em notas salvas que ainda não foram enviadas ao Sefin Nacional. Verifique antes do fechamento da competência.`,
        badge: 'Ação Recomendada',
        acaoRotulo: 'Ver rascunhos',
        aoClicarAcao: onFiltrarRascunhos,
      });
    }

    // REGRA 2: Concentração de Tomadores (Risco de Carteira / Dependência)
    if (notasPrestadas.length >= 2 && totalFaturado > 0) {
      const tomadoresMap = new Map<string, { nome: string; doc: string; valor: number; qtd: number }>();
      for (const n of notasPrestadas) {
        const chave = n.tomadorCnpjCpf || n.tomadorRazaoSocial || 'desconhecido';
        const atual = tomadoresMap.get(chave) || {
          nome: n.tomadorRazaoSocial || 'Tomador',
          doc: n.tomadorCnpjCpf || '',
          valor: 0,
          qtd: 0,
        };
        atual.valor += n.valorServicos || 0;
        atual.qtd += 1;
        tomadoresMap.set(chave, atual);
      }

      const ordenados = Array.from(tomadoresMap.values()).sort((a, b) => b.valor - a.valor);
      const maiorTomador = ordenados[0];
      if (maiorTomador && maiorTomador.valor > 0) {
        const pct = (maiorTomador.valor / totalFaturado) * 100;
        if (pct >= 35) {
          list.push({
            id: 'concentracao_tomador',
            tipo: pct >= 60 ? 'alerta' : 'estrategico',
            icone: Building2,
            titulo: `Concentração de Receita: ${pct.toFixed(0)}% com ${maiorTomador.nome}`,
            descricao: `O cliente ${maiorTomador.nome} representa ${fmt.currency(maiorTomador.valor)} (${maiorTomador.qtd} nota(s)). Alto índice de dependência econômica nesta competência.`,
            badge: pct >= 60 ? 'Risco Alto' : 'Concentrado',
            acaoRotulo: 'Filtrar cliente',
            aoClicarAcao: () => onBuscarTomador?.(maiorTomador.doc || maiorTomador.nome),
          });
        }
      }
    }

    // REGRA 3: Retenções na Fonte (Créditos Tributários & Fluxo de Caixa)
    let totalRetencoes = 0;
    let totalIssRetido = 0;
    for (const n of notasPrestadas) {
      const pis = n.valorPis || 0;
      const cofins = n.valorCofins || 0;
      const csll = n.valorCsll || 0;
      const ir = n.valorIr || 0;
      const inss = n.valorInss || 0;
      const iss = n.issRetido ? (n.valorIss || 0) : 0;
      totalRetencoes += (pis + cofins + csll + ir + inss);
      totalIssRetido += iss;
    }

    if (totalRetencoes > 0 || totalIssRetido > 0) {
      list.push({
        id: 'retencoes_tributarias',
        tipo: 'estrategico',
        icone: Coins,
        titulo: `${fmt.currency(totalRetencoes + totalIssRetido)} Retidos na Fonte`,
        descricao: `Tributos federais (${fmt.currency(totalRetencoes)}) e ISS retido (${fmt.currency(totalIssRetido)}) deduzem o valor a pagar na guia mensal da Receita/Prefeitura e preservam seu caixa contra bitributação.`,
        badge: 'Crédito Fiscal',
      });
    }

    // REGRA 4: Saldo Operacional de Serviços (Prestados vs Tomados)
    if (totalFaturado > 0 && totalTomado > 0) {
      const saldoServicos = totalFaturado - totalTomado;
      const proporcaoTomados = (totalTomado / totalFaturado) * 100;

      if (saldoServicos > 0) {
        list.push({
          id: 'saldo_servicos_positivo',
          tipo: 'positivo',
          icone: TrendingUp,
          titulo: `Superávit em Serviços: ${fmt.currency(saldoServicos)}`,
          descricao: `A empresa faturou ${fmt.currency(totalFaturado)} e terceirizou ${fmt.currency(totalTomado)} (${proporcaoTomados.toFixed(1)}% de terceirização sobre o faturamento).`,
          badge: 'Equilíbrio Saudável',
          acaoRotulo: 'Ver tomadas',
          aoClicarAcao: onFiltrarTomadas,
        });
      } else {
        list.push({
          id: 'saldo_servicos_negativo',
          tipo: 'perigo',
          icone: TrendingDown,
          titulo: `Volume Tomado Supera Emitido (-${fmt.currency(Math.abs(saldoServicos))})`,
          descricao: `Neste período, os serviços tomados de fornecedores (${fmt.currency(totalTomado)}) foram superiores às notas de serviços prestadas (${fmt.currency(totalFaturado)}).`,
          badge: 'Atenção aos Custos',
          acaoRotulo: 'Ver notas tomadas',
          aoClicarAcao: onFiltrarTomadas,
        });
      }
    }

    // REGRA 5: Saúde do Certificado Digital A1 ou Procuração
    const cert = config?.certificado;
    if (cert?.validoAte) {
      const dVenc = new Date(cert.validoAte).getTime();
      const diasRestantes = Math.ceil((dVenc - Date.now()) / (1000 * 60 * 60 * 24));
      if (diasRestantes <= 0) {
        list.push({
          id: 'cert_vencido',
          tipo: 'perigo',
          icone: AlertTriangle,
          titulo: 'Certificado Digital A1 Vencido',
          descricao: 'O certificado digital cadastrado expirou. A transmissão de novas NFS-e ficará bloqueada na SEFIN até o envio do novo arquivo .pfx.',
          badge: 'Crítico',
          acaoRotulo: 'Renovar certificado',
          aoClicarAcao: onAbrirConfig,
        });
      } else if (diasRestantes <= 30) {
        list.push({
          id: 'cert_vencendo',
          tipo: 'alerta',
          icone: ShieldCheck,
          titulo: `Certificado Vence em ${diasRestantes} Dia(s)`,
          descricao: `O certificado A1 expira em ${new Date(cert.validoAte).toLocaleDateString('pt-BR')}. Agende a renovação para não interromper o faturamento.`,
          badge: 'Renovação Próxima',
          acaoRotulo: 'Configurar emissor',
          aoClicarAcao: onAbrirConfig,
        });
      }
    }

    // Se nenhuma nota ou se estiver tudo limpo
    if (list.length === 0 && notas.length > 0) {
      list.push({
        id: 'operacao_regular',
        tipo: 'positivo',
        icone: CheckCircle2,
        titulo: 'Operação Fiscal Regular e Saudável',
        descricao: `${notasPrestadas.length} nota(s) emitida(s) somando ${fmt.currency(totalFaturado)} com sequência e retenções em conformidade.`,
        badge: 'Tudo em Ordem',
      });
    }

    return list;
  }, [notas, empresa, config, onFiltrarRascunhos, onFiltrarTomadas, onBuscarTomador, onAbrirConfig]);

  // 2. Consulta à IA Generativa (Gemini) para diagnóstico estratégico avançado
  const gerarAnaliseComIa = useCallback(async () => {
    try {
      setGerandoIa(true);

      const totalPrestadas = notas.filter(n => n.status !== 'rascunho').reduce((s, n) => s + (n.valorServicos || 0), 0);
      const totalRascunho = notas.filter(n => n.status === 'rascunho').length;
      const servicosUnicos = Array.from(new Set(notas.map(n => n.discriminacao).filter(Boolean))).slice(0, 5).join('; ');

      const prompt = `Você é o Auditor e Analista Fiscal de Elite do sistema.
Analise a situação de emissão e tomada de NFS-e (Notas Fiscais de Serviço Eletrônicas) da empresa:
- Razão Social: ${empresa?.razaoSocial || 'Cliente'}
- CNPJ: ${empresa?.cnpj || 'Não informado'}
- Faturamento de Serviços no Período: R$ ${totalPrestadas.toLocaleString('pt-BR')}
- Quantidade Total de Notas Registradas: ${notas.length}
- Notas em Rascunho (não transmitidas): ${totalRascunho}
- Principais Serviços Prestados/Tomados: ${servicosUnicos || 'Serviços em geral'}

Escreva um parecer executivo conciso em 3 pontos objetivos:
1. Avaliação do Volume e Faturamento de Serviços (tendência e regularidade);
2. Ponto de Atenção Contábil/Tributário (retenções na fonte, alíquotas ou rascunhos);
3. Recomendação Estratégica para o Próximo Mês.

Responda em linguagem direta, profissional, em Português do Brasil, formatado com tópicos claros.`;

      const respostaTexto = await askClaude({
        prompt,
        maxTokens: 1200,
      });
      if (!respostaTexto) throw new Error('Falha na comunicação com o Claude');
      setAnaliseIaGerada(respostaTexto);
    } catch (err) {
      console.error('Erro ao gerar análise profunda de NFS-e com IA:', err);
      setAnaliseIaGerada('Não foi possível conectar com o motor de IA no momento. Consulte as recomendações automáticas acima.');
    } finally {
      setGerandoIa(false);
    }
  }, [notas, empresa]);

  if (!empresa) return null;

  return (
    <div
      className="card"
      style={{
        padding: expandido ? '18px 22px' : '12px 18px',
        marginBottom: 18,
      }}
    >
      {/* Cabeçalho do Bloco de Auditoria */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 12,
          paddingBottom: expandido ? 14 : 0,
          borderBottom: expandido ? '1px solid var(--border-light, var(--dk-bd-efede8, #efede8))' : 'none',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <span className="saas-icon-box gold">
            <Sparkles size={15} />
          </span>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <strong style={{ fontSize: 14.5, fontWeight: 700, color: 'var(--text-primary, var(--dk-tx-141413, #141413))' }}>
                Auditoria & Leitura das Notas de Serviço
              </strong>
              <span className="badge badge-gray">
                {insightsDeterministas.length} diagnóstico(s)
              </span>
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={() => { if (!expandido) setExpandido(true); gerarAnaliseComIa(); }}
            disabled={gerandoIa}
            className="btn btn-secondary btn-sm"
            style={{ borderRadius: 9 }}
          >
            <BrainCircuit size={14} className={gerandoIa ? 'animate-spin' : ''} />
            {gerandoIa ? 'Auditando...' : (analiseIaGerada ? 'Atualizar Parecer' : 'Gerar Parecer Fiscal')}
          </button>

          {onAbrirCopilot && (
            <button
              type="button"
              onClick={onAbrirCopilot}
              className="btn btn-secondary btn-sm"
              style={{ borderRadius: 9 }}
            >
              <Lightbulb size={14} color="#a88948" />
              Consultar Copiloto
            </button>
          )}

          <button
            type="button"
            onClick={() => setExpandido(!expandido)}
            className="btn btn-secondary btn-sm"
            style={{ borderRadius: 9, padding: '6px 10px' }}
            title={expandido ? 'Recolher diagnósticos' : 'Ver diagnósticos'}
          >
            {expandido ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
          </button>
        </div>
      </div>

      {/* Conteúdo Expansível */}
      {expandido && (
        <div style={{ marginTop: 16, display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))',
              gap: 12,
            }}
          >
            {insightsDeterministas.map(item => {
              const Icone = item.icone;
              const cores = {
                positivo: { borda: '#cbe3d3', bg: '#f5fbf7', texto: '#166534', acento: '#15803d' },
                alerta: { borda: '#e4d7b7', bg: '#fbf8f1', texto: '#846522', acento: '#a88948' },
                perigo: { borda: '#ecc9c9', bg: '#fdf6f6', texto: '#991b1b', acento: '#b91c1c' },
                estrategico: { borda: '#dedad1', bg: '#f6f5f2', texto: '#4a4945', acento: '#600000' },
              }[item.tipo];

              return (
                <div
                  key={item.id}
                  style={{
                    background: 'var(--dk-bg-ffffff, #ffffff)',
                    border: '1px solid var(--dk-bd-e2dfd7, #e2dfd7)',
                    borderRadius: 12,
                    padding: '15px 16px',
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                  }}
                >
                  <div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8, marginBottom: 8 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <div
                          style={{
                            width: 28,
                            height: 28,
                            borderRadius: 8,
                            background: cores.bg,
                            color: cores.acento,
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                          }}
                        >
                          <Icone size={15} />
                        </div>
                        <span style={{ fontSize: 14.5, fontWeight: 700, color: 'var(--dk-tx-111827, #111827)' }}>
                          {item.titulo}
                        </span>
                      </div>
                      {item.badge && (
                        <span
                          style={{
                            fontSize: 12.5,
                            fontWeight: 700,
                            padding: '2px 7px',
                            borderRadius: 99,
                            background: cores.bg,
                            color: cores.texto,
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {item.badge}
                        </span>
                      )}
                    </div>
                    <p style={{ margin: 0, fontSize: 14, color: 'var(--dk-tx-4b5563, #4b5563)', lineHeight: 1.5 }}>
                      {item.descricao}
                    </p>
                  </div>

                  {item.acaoRotulo && item.aoClicarAcao && (
                    <div style={{ marginTop: 12, paddingTop: 10, borderTop: '1px solid var(--dk-bd-f3f4f6, #f3f4f6)' }}>
                      <button
                        type="button"
                        onClick={item.aoClicarAcao}
                        style={{
                          background: 'transparent',
                          border: 'none',
                          padding: 0,
                          color: 'var(--dk-tx-600000, #600000)',
                          fontSize: 14,
                          fontWeight: 600,
                          cursor: 'pointer',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 4,
                        }}
                      >
                        {item.acaoRotulo} <ArrowRight size={12} />
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Bloco de Parecer Profundo Gerado pela IA */}
          {analiseIaGerada && (
            <div
              className="saas-obsidian-card"
              style={{
                padding: '20px 24px',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <BrainCircuit size={17} color="#dfd0ad" />
                  <span style={{ fontSize: 12.5, fontWeight: 700, letterSpacing: '0.06em', textTransform: 'uppercase', color: '#dfd0ad' }}>
                    Parecer do Auditor Fiscal
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setAnaliseIaGerada(null)}
                  style={{
                    background: 'transparent',
                    border: 'none',
                    color: '#b5b2a8',
                    cursor: 'pointer',
                    fontSize: 13.5,
                  }}
                >
                  Fechar
                </button>
              </div>
              <div
                style={{
                  fontSize: 14,
                  lineHeight: 1.65,
                  color: '#f3f2ee',
                }}
              >
                {/* A IA responde em Markdown: antes aparecia cru, com ** e ## na tela. */}
                <MarkdownLeve texto={analiseIaGerada} />
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

