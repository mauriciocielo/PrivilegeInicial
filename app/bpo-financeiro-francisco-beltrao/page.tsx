import { publico } from "../../lib/site/db";
import { Extras } from "../../components/site/Extras";
const pageId="bpo-financeiro-francisco-beltrao";
export const dynamic="force-dynamic";
import type { Metadata } from 'next';
import Link from 'next/link';
import Image from 'next/image';
import { ArrowLeft, ChevronRight, DollarSign, Clock, BarChart3, ShieldCheck, Phone } from 'lucide-react';
import WhatsAppIcon from '@/components/WhatsAppIcon';

const PAGE_TITLE = 'BPO Financeiro em Francisco Beltrão';
const PAGE_DESC =
  'Terceirize o financeiro da sua empresa em Francisco Beltrão com a Privilege Contabilidade. Contas a pagar, receber, conciliação diária e fluxo de caixa.';

const metadataOriginal: Metadata = {
  title: PAGE_TITLE,
  description: PAGE_DESC,
  keywords: [
    'BPO financeiro Francisco Beltrão',
    'terceirização do financeiro Francisco Beltrão PR',
    'gestão financeira para empresas',
    'contas a pagar e receber terceirizado',
    'fluxo de caixa Francisco Beltrão',
    'consultoria financeira sudoeste do Paraná',
  ],
  alternates: {
    canonical: 'https://privilegecontabilidade.cnt.br/bpo-financeiro-francisco-beltrao',
  },
  openGraph: {
    title: `${PAGE_TITLE} | Privilege`,
    description: PAGE_DESC,
    url: 'https://privilegecontabilidade.cnt.br/bpo-financeiro-francisco-beltrao',
    images: [{ url: '/og-image.png', width: 1200, height: 630, alt: 'Privilege Contabilidade e Consultoria' }],
  },
  twitter: {
    card: 'summary_large_image',
    title: `${PAGE_TITLE} | Privilege`,
    description: PAGE_DESC,
    images: ['/og-image.png'],
  },
};

const serviceJsonLd = {
  '@context': 'https://schema.org',
  '@graph': [
    {
      '@type': 'Service',
      '@id': 'https://privilegecontabilidade.cnt.br/bpo-financeiro-francisco-beltrao#service',
      name: 'BPO Financeiro em Francisco Beltrão',
      serviceType: 'BPO Financeiro e Terceirização da Gestão Financeira',
      description: PAGE_DESC,
      url: 'https://privilegecontabilidade.cnt.br/bpo-financeiro-francisco-beltrao',
      provider: {
        '@id': 'https://privilegecontabilidade.cnt.br/#organization',
      },
      areaServed: [
        { '@type': 'City', name: 'Francisco Beltrão' },
        { '@type': 'AdministrativeArea', name: 'Sudoeste do Paraná' },
        { '@type': 'AdministrativeArea', name: 'Paraná' },
      ],
    },
    {
      '@type': 'BreadcrumbList',
      itemListElement: [
        {
          '@type': 'ListItem',
          position: 1,
          name: 'Início',
          item: 'https://privilegecontabilidade.cnt.br/',
        },
        {
          '@type': 'ListItem',
          position: 2,
          name: 'BPO Financeiro em Francisco Beltrão',
          item: 'https://privilegecontabilidade.cnt.br/bpo-financeiro-francisco-beltrao',
        },
      ],
    },
  ],
};

export async function generateMetadata(){
  const {docs}=await publico();
  const d=docs.find(p=>p.kind==="pagina"&&p.id===pageId);
  return d?{...metadataOriginal,title:d.seo||d.title,description:d.desc||d.text.slice(0,160),openGraph:{...metadataOriginal.openGraph,title:d.seo||d.title,description:d.desc||d.text.slice(0,160)}}:metadataOriginal;
}
export default async function BpoFinanceiroPage() {
  const {docs,phones}=await publico();
  const edit=docs.find(p=>p.kind==="pagina"&&p.id===pageId);
  const whatsAppUrl = 'https://wa.me/'+phones.BPO+'?text=Ol%C3%A1!%20Gostaria%20de%20saber%20mais%20sobre%20o%20BPO%20Financeiro%20para%20minha%20empresa%20em%20Francisco%20Beltr%C3%A3o.';

  return (
    <div style={{ background: '#fdfdfd', color: '#171717', minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(serviceJsonLd) }}
      />

      {/* Header Institucional */}
      <header style={{ borderBottom: '1px solid #e5e5e5', background: '#fff', position: 'sticky', top: 0, zIndex: 50 }}>
        <div style={{ maxWidth: 'var(--site-shell)', margin: '0 auto', padding: '18px var(--site-gutter)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '16px', flexWrap: 'wrap' }}>
          <Link href="/" style={{ display: 'inline-flex', alignItems: 'center' }}>
            <Image src="/privilege-logo-colorida.svg" alt="Privilege Contabilidade e Consultoria" width={170} height={42} priority />
          </Link>
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
            <Link
              href="/"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '8px',
                color: '#525252',
                textDecoration: 'none',
                fontSize: '15.5px',
                fontWeight: 500,
                padding: '8px 14px',
                borderRadius: '8px',
                border: '1px solid #e5e5e5',
              }}
            >
              <ArrowLeft size={16} /> Voltar ao Início
            </Link>
            <a
              href={whatsAppUrl}
              target="_blank"
              rel="noopener noreferrer"
              style={{
                background: '#600000',
                color: '#fff',
                padding: '8px 18px',
                borderRadius: '8px',
                textDecoration: 'none',
                fontWeight: 600,
                fontSize: '15.5px',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '8px',
              }}
            >
              <WhatsAppIcon size={16} color="#ffffff" /> Falar no WhatsApp
            </a>
          </div>
        </div>
      </header>

      {/* Breadcrumb */}
      <nav style={{ background: '#f5f5f7', borderBottom: '1px solid #eaeaea', padding: '12px var(--site-gutter)', fontSize: '14.5px' }}>
        <div style={{ maxWidth: 'var(--site-content)', margin: '0 auto', display: 'flex', alignItems: 'center', gap: '8px', color: '#737373', flexWrap: 'wrap' }}>
          <Link href="/" style={{ color: '#525252', textDecoration: 'none' }}>Início</Link>
          <ChevronRight size={14} />
          <span style={{ color: '#600000', fontWeight: 600 }}>BPO Financeiro em Francisco Beltrão</span>
        </div>
      </nav>

      {/* Hero do Serviço */}
      <main className="privilege-article" style={{ maxWidth: 'var(--site-shell)', width: '100%', margin: '0 auto', padding: '48px var(--site-gutter) 80px', flex: 1 }}>
        <div style={{ textAlign: 'center', maxWidth: '800px', margin: '0 auto 48px' }}>
          <span style={{ color: '#600000', fontSize: '14.5px', fontWeight: 700, letterSpacing: '0.12em', textTransform: 'uppercase', display: 'inline-block', marginBottom: '12px' }}>
            Terceirização da Gestão Financeira (BPO)
          </span>
          <h1 style={{ fontSize: '44px', lineHeight: 1.15, fontWeight: 800, margin: '0 0 12px 0', color: '#111' }}>{edit?.title||<>
            BPO Financeiro em Francisco Beltrão
          </>}</h1>{edit&&<p>{edit.text}</p>}
          <p style={{ fontSize: '22px', fontWeight: 600, lineHeight: 1.4, color: '#600000', margin: '0 0 18px 0' }}>
            Saiba quanto entrou, quanto saiu e o que ainda vence neste mês.
          </p>
          <p style={{ fontSize: '18px', lineHeight: 1.6, color: '#525252', margin: '0 0 32px 0' }}>
            A Privilege acompanha as contas a pagar e a receber e confere os lançamentos bancários todos os dias. Os relatórios mostram o saldo disponível e os próximos compromissos da empresa.
          </p>
          <div style={{ display: 'flex', gap: '16px', justifyContent: 'center', flexWrap: 'wrap' }}>
            <a
              href={whatsAppUrl}
              target="_blank"
              rel="noopener noreferrer"
              style={{
                background: '#600000',
                color: '#fff',
                padding: '16px 36px',
                borderRadius: '12px',
                fontWeight: 600,
                fontSize: '16px',
                textDecoration: 'none',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '10px',
                boxShadow: '0 4px 14px rgba(96,0,0,0.25)',
              }}
            >
              <WhatsAppIcon size={20} color="#ffffff" /> Solicitar Diagnóstico de BPO Gratuito
            </a>
            <a
              href="tel:+554630351018"
              style={{
                background: '#fff',
                color: '#600000',
                border: '1px solid #600000',
                padding: '16px 28px',
                borderRadius: '12px',
                fontWeight: 600,
                fontSize: '16px',
                textDecoration: 'none',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '8px',
              }}
            >
              <Phone size={18} /> (46) 3035-1018
            </a>
          </div>
        </div>

        {/* O que é o BPO */}
        <section style={{ marginBottom: '56px', background: '#fff', border: '1px solid #e5e5e5', borderRadius: '24px', padding: '40px' }}>
          <h2 style={{ fontSize: '28px', fontWeight: 700, margin: '0 0 18px 0', color: '#111' }}>
            O que é BPO Financeiro e por que ele transforma empresas no Sudoeste do Paraná?
          </h2>
          <p style={{ fontSize: '16px', lineHeight: 1.7, color: '#404040', marginBottom: '18px' }}>
            <strong>BPO (Business Process Outsourcing) Financeiro</strong> é a terceirização completa ou parcial das rotinas operacionais do departamento financeiro da sua empresa. Em vez de contratar analistas, auxiliares e investir em softwares caros, você conta com a equipe especializada da Privilege Contabilidade executando suas operações financeiras com padrão de auditoria.
          </p>
          <p style={{ fontSize: '16px', lineHeight: 1.7, color: '#404040', margin: 0 }}>
            Em Francisco Beltrão e em todo o Paraná, empresários de comércio, serviços, agro e indústrias sofrem com a falta de tempo: o dono da empresa perde horas inserindo comprovantes bancários, agendando boletos e tentando entender para onde o lucro foi. O BPO Financeiro resolve essa dor na raiz.
          </p>
        </section>

        {/* Pilares do Serviço */}
        <section style={{ marginBottom: '56px' }}>
          <h2 style={{ fontSize: '28px', fontWeight: 700, margin: '0 0 28px 0', color: '#111', textAlign: 'center' }}>
            O que está incluído no BPO Financeiro da Privilege?
          </h2>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 280px), 1fr))', gap: '24px' }}>
            {[
              {
                icon: <Clock size={28} color="#600000" />,
                title: 'Contas a Pagar',
                desc: 'Organização de notas, agendamento de boletos e tributos no seu banco. Você apenas dá a autorização final com 1 clique.',
              },
              {
                icon: <DollarSign size={28} color="#600000" />,
                title: 'Contas a Receber & Cobrança',
                desc: 'Emissão de notas fiscais, boletos registrados, acompanhamento da régua de cobrança preventiva e combate à inadimplência.',
              },
              {
                icon: <ShieldCheck size={28} color="#600000" />,
                title: 'Conciliação Bancária Diária',
                desc: 'Conferência diária centavo por centavo entre o extrato bancário, contas digitais e as vendas no cartão e PIX.',
              },
              {
                icon: <BarChart3 size={28} color="#600000" />,
                title: 'DRE & Fluxo de Caixa (DFC)',
                desc: 'Relatórios visuais e objetivos: saiba exatamente a margem real de cada produto, os custos fixos e a previsão de caixa para 30, 60 e 90 dias.',
              },
            ].map(col => (
              <div key={col.title} style={{ background: '#fff', border: '1px solid #e5e5e5', borderRadius: '20px', padding: '32px', display: 'flex', flexDirection: 'column', gap: '14px' }}>
                <div>{col.icon}</div>
                <h3 style={{ fontSize: '20px', fontWeight: 700, margin: 0, color: '#111' }}>{col.title}</h3>
                <p style={{ fontSize: '15px', lineHeight: 1.6, color: '#525252', margin: 0 }}>{col.desc}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Como funciona na prática */}
        <section style={{ marginBottom: '56px', background: '#fafafa', border: '1px solid #eaeaea', borderRadius: '24px', padding: '40px' }}>
          <h2 style={{ fontSize: '28px', fontWeight: 700, margin: '0 0 20px 0', color: '#111' }}>
            Como funciona a operação no dia a dia?
          </h2>
          <div style={{ display: 'grid', gap: '20px' }}>
            {[
              { step: '1', title: 'Envio Digital dos Documentos', desc: 'Sua empresa nos envia notas, contratos e comprovantes via plataforma segura, WhatsApp ou e-mail.' },
              { step: '2', title: 'Processamento e Agendamento', desc: 'Nossos analistas lançam os dados no ERP em nuvem (Omie, Bling ou parceiros) e preparam os pagamentos no banco sem acesso para movimentar — apenas agendar.' },
              { step: '3', title: 'Aprovação pelo Gestor', desc: 'Com total autonomia e segurança, o empresário aprova os pagamentos diretamente pelo app do seu próprio banco.' },
              { step: '4', title: 'Reunião Mensal de Resultados', desc: 'Apresentamos um painel executivo com a rentabilidade real, ponto de equilíbrio e orientações tributárias.' },
            ].map(st => (
              <div key={st.step} style={{ display: 'flex', gap: '20px', alignItems: 'flex-start' }}>
                <span style={{ background: '#600000', color: '#fff', width: '36px', height: '36px', borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700, flexShrink: 0 }}>
                  {st.step}
                </span>
                <div>
                  <h4 style={{ fontSize: '17px', fontWeight: 700, margin: '0 0 4px 0', color: '#111' }}>{st.title}</h4>
                  <p style={{ fontSize: '15px', color: '#525252', margin: 0, lineHeight: 1.6 }}>{st.desc}</p>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* FAQ do Serviço */}
        <section style={{ marginBottom: '56px' }}>
          <h2 style={{ fontSize: '28px', fontWeight: 700, margin: '0 0 24px 0', color: '#111', textAlign: 'center' }}>
            Dúvidas Frequentes sobre BPO Financeiro
          </h2>
          <div style={{ display: 'grid', gap: '16px' }}>
            {[
              {
                q: 'A Privilege terá acesso para transferir dinheiro da minha conta?',
                a: 'Não! O BPO opera com perfil de operador secundário disponibilizado pelos próprios bancos. Nós apenas cadastramos e agendamos os pagamentos. A liberação final com senha ou token de segurança é 100% exclusiva de você, gestor.',
              },
              {
                q: 'O BPO Financeiro substitui meu contador?',
                a: 'Na Privilege, o BPO e a contabilidade andam juntos sob o mesmo teto! Isso elimina retrabalho, reduz impostos e garante que sua escrituração fiscal e balanço estejam sempre em dia.',
              },
              {
                q: 'Minha empresa é pequena, o BPO serve para mim?',
                a: 'Sim! Atendemos desde profissionais liberais e pequenas empresas até médias corporações. Contratar o BPO custa uma fração do salário, encargos e riscos trabalhistas de um funcionário interno.',
              },
            ].map(f => (
              <div key={f.q} style={{ background: '#fff', border: '1px solid #e5e5e5', borderRadius: '16px', padding: '24px' }}>
                <h3 style={{ fontSize: '17px', fontWeight: 700, margin: '0 0 8px 0', color: '#111' }}>{f.q}</h3>
                <p style={{ fontSize: '15px', color: '#525252', margin: 0, lineHeight: 1.65 }}>{f.a}</p>
              </div>
            ))}
          </div>
        </section>

        {/* CTA Final */}
        <section style={{ background: 'linear-gradient(135deg, #600000, #3b0000)', color: '#fff', borderRadius: '24px', padding: '48px 36px', textAlign: 'center' }}>
          <h2 style={{ fontSize: '32px', fontWeight: 800, margin: '0 0 16px 0', color: '#fff' }}>
            Quer ter clareza total do seu caixa a partir deste mês?
          </h2>
          <p style={{ fontSize: '17px', color: 'rgba(255,255,255,0.85)', maxWidth: '640px', margin: '0 auto 32px' }}>
            Agende uma conversa rápida com Marcos Cancelier (CRC-PR 062232/O-1) e Mauricio Cielo (CRC-PR 082974/O-7). Vamos analisar seus processos atuais e mostrar o modelo ideal de BPO para sua empresa em Francisco Beltrão.
          </p>
          <a
            href={whatsAppUrl}
            target="_blank"
            rel="noopener noreferrer"
            style={{
              background: '#fff',
              color: '#600000',
              padding: '16px 36px',
              borderRadius: '12px',
              fontWeight: 700,
              fontSize: '16px',
              textDecoration: 'none',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '10px',
            }}
          >
            <WhatsAppIcon size={20} color="#ffffff" /> Falar com um Consultor no WhatsApp
          </a>
        </section>
        <Extras id={pageId} phones={phones}/>
      </main>

      {/* Footer com NAP Text e Telefone Clicável */}
      <footer style={{ borderTop: '1px solid #e5e5e5', background: '#111', color: '#a3a3a3', padding: '36px var(--site-gutter)', fontSize: '14.5px' }}>
        <div style={{ maxWidth: 'var(--site-content)', margin: '0 auto', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '16px' }}>
          <div>
            <strong style={{ color: '#fff' }}>Privilege Contabilidade e Consultoria</strong> · Privilege Consultoria Ltda (CNPJ 58.033.979/0001-84)<br />
            Rua Pará, 127, Sala 03 – Centro, Francisco Beltrão – PR, CEP 85601-290 · Telefone:{' '}
            <a href="tel:+554630351018" style={{ color: '#fff', textDecoration: 'none' }}>(46) 3035-1018</a> · E-mail:{' '}
            <a href="mailto:contato@privilegecontabilidade.cnt.br" style={{ color: '#a3a3a3', textDecoration: 'none' }}>contato@privilegecontabilidade.cnt.br</a>
          </div>
          <div style={{ display: 'flex', gap: '16px', flexWrap: 'wrap' }}>
            <Link href="/" style={{ color: '#fff', textDecoration: 'none' }}>Início</Link>
            <Link href="/planejamento-tributario" style={{ color: '#fff', textDecoration: 'none' }}>Planejamento Tributário</Link>
            <Link href="/abertura-de-empresa-francisco-beltrao" style={{ color: '#fff', textDecoration: 'none' }}>Abertura de Empresa</Link>
            <Link href="/contabilidade-agronegocio" style={{ color: '#fff', textDecoration: 'none' }}>Agronegócio</Link>
            <Link href="/contato" style={{ color: '#fff', textDecoration: 'none' }}>Contato</Link>
            <Link href="/privacidade" style={{ color: '#fff', textDecoration: 'none' }}>Privacidade</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
