'use client';

import styles from './inicio.module.css';
import Arcos from './Arcos';
import SectionGuide from './SectionGuide';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { inter as sans } from './fonts';
import {
  Menu,
  X,
  CheckCircle2,
  ChevronDown,
  ExternalLink,
  MapPin,
  Phone,
  Mail,
  Clock,
  ArrowRight,
  MessageCircle,
} from 'lucide-react';
import { consultoriaServices, contabilidadeServices, faqs, cnds } from './pageData';
import PopupInicial from '../components/PopupInicial';
import StoreLocator from '../components/StoreLocator';

const GOOGLE_MAPS_URL =
  'https://www.google.com/maps/place/?q=place_id:ChIJmbblyQdz8JQReoz1xenqkKA';

import { hubs, type Area } from '../lib/site/catalogo';
import { linkWa } from '../lib/site/tipos';
import { Privacidade } from '../components/site/Interacoes';
export default function Inicio({ title, description, phones, bios, children }: { title:string;description:string;phones:Record<Area,string>;bios:string[];children:React.ReactNode }) {
  const [activeTab, setActiveTab] = useState<'contabilidade' | 'consultoria'>('contabilidade');
  const home = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!home.current || !('IntersectionObserver' in window)) return;
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        entry.target.classList.add(styles.entered);
        observer.unobserve(entry.target);
      }
    });
    home.current.querySelectorAll(
      '.hub-card, .impact-card, .stat-card, .partner-card, .mvv-card, .cnd-card, h2, .faq-item, .footer-grid > div, .grid > .card, #contato, #pessoal, #impostometro iframe'
    ).forEach(element => observer.observe(element));
    return () => observer.disconnect();
  }, [activeTab]);

  const [menuOpen, setMenuOpen] = useState(false);
  const [openFaq, setOpenFaq] = useState<number | null>(null);

  const currentServices = activeTab === 'contabilidade' ? contabilidadeServices : consultoriaServices;

  const trackWhatsAppClick = (origin: string) => {
    if (typeof window !== 'undefined' && (window as any).gtag) {
      (window as any).gtag('event', 'click_whatsapp', {
        event_category: 'engagement',
        event_label: origin,
        value: 1,
      });
    }
  };

  const whatsAppMainUrl =
    'https://wa.me/554630351018?text=Ol%C3%A1!%20Gostaria%20de%20agendar%20um%20diagn%C3%B3stico%20com%20a%20Privilege%20Contabilidade.';

  return (
    <div ref={home} id="inicio" className={`page ${styles.home} ${sans.className}`}>
      <SectionGuide />
      <style>{`
        .page {
          --bg: #f9f8f6;
          --text: #141416;
          --text-light: #52525b;
          --accent: #600000;
          --border: #e4e2dd;
          background: var(--bg); color: var(--text); line-height: 1.6;
          -webkit-font-smoothing: antialiased;
        }



        /* Typography */
        h1, h2, h3 { font-family: ${sans.style.fontFamily}; font-weight: 700; letter-spacing: -0.02em; color: #111113; }
        h1 { font-size: 52px; line-height: 1.03; margin-bottom: 24px; letter-spacing: -0.025em; }
        h2 { font-size: 40px; margin-bottom: 36px; letter-spacing: -0.02em; }

        /* Navigation */
        nav { padding: 28px 0; display: flex; align-items: center; justify-content: space-between; border-bottom: 1px solid rgba(20,20,22,0.06); }
        .nav-links { display: flex; gap: 28px; align-items: center; }
        .nav-link { text-decoration: none; color: var(--text); font-weight: 500; font-size: 14.5px; transition: color 0.18s; }
        .nav-link:hover { color: var(--accent); }
        .client-btn { background: var(--accent); color: #fff; padding: 9px 20px; border-radius: 8px; text-decoration: none; font-weight: 600; font-size: 14px; transition: background 0.18s; }
        .client-btn:hover { background: #3b0000; }

        /* Hero */
        .hero-btn { background: var(--accent); color: #fff; padding: 15px 32px; border-radius: 10px; font-weight: 600; text-decoration: none; display: inline-flex; align-items: center; gap: 10px; transition: background 0.2s, border-color 0.2s; font-size: 15.5px; }
        .hero-btn:hover { background: #141416; }

        /* Hub de Soluções Rápidas */
        #rodape a{min-height:26px;display:inline-flex;align-items:center}
        .mais-servicos{position:relative}.mais-servicos summary{cursor:pointer;list-style:none}.mais-servicos div{position:absolute;top:100%;z-index:80;background:white;width:min(260px,80vw);padding:12px 18px;border:1px solid var(--border);border-radius:12px;box-shadow:0 12px 25px #0001}.mais-servicos div a{display:block;padding:6px;color:#600000;text-decoration:none}.mais-servicos div a:hover{text-decoration:underline}@media(max-width:1100px){.mais-servicos div{position:static;max-height:40vh;overflow:auto}}
        .solutions-hub { display: grid; grid-template-columns: repeat(4, 1fr); gap: 18px; margin: 36px 0 76px; }
        .hub-card { background: #fff; border: 1px solid var(--border); padding: 24px; border-radius: 14px; text-decoration: none; color: inherit; transition: transform 0.2s ease, border-color 0.2s ease, box-shadow 0.2s ease; display: flex; flex-direction: column; justify-content: space-between; }
        .hub-card:hover { transform: translateY(-2px); border-color: var(--accent); box-shadow: 0 12px 24px -10px rgba(96,0,0,0.12); }
        .hub-tag { font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.1em; color: var(--accent); margin-bottom: 8px; }

        /* Impact Section */
        .impact-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 32px; margin: 40px 0 70px; }
        .impact-card { background: #111113; color: #fff; padding: 56px; border-radius: 20px; display: flex; flex-direction: column; justify-content: center; }
        .stat-card { background: #fff; border: 1px solid var(--border); padding: 44px; border-radius: 20px; font-variant-numeric: tabular-nums; }

        /* Tabs Switcher */
        .tabs-wrapper { display: flex; justify-content: center; margin-bottom: 40px; }
        .tabs-container { background: #efeee9; padding: 5px; border-radius: 99px; display: inline-flex; gap: 6px; border: 1px solid var(--border); }
        .tab-btn { background: transparent; border: none; padding: 12px 28px; border-radius: 99px; font-size: 15px; font-weight: 600; cursor: pointer; color: var(--text-light); transition: all 0.2s ease; }
        .tab-btn.active { background: #fff; color: #111113; box-shadow: 0 2px 8px rgba(0,0,0,0.06); }

        /* Services Grid */
        .grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 28px; }
        .card { background: #fff; border: 1px solid var(--border); padding: 40px; border-radius: 18px; transition: transform 0.2s ease, border-color 0.2s ease, box-shadow 0.2s ease; }
        .card:hover { transform: translateY(-2px); border-color: var(--accent); box-shadow: 0 16px 28px -12px rgba(0,0,0,0.08); }
        .item-list { list-style: none; padding: 0; margin-top: 22px; }
        .item-list li { margin-bottom: 12px; font-size: 15px; color: var(--text-light); display: flex; align-items: center; gap: 10px; }

        /* Partners Grid */
        .mvv-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 24px; }
        .mvv-card { background: #fff; padding: 30px; border-radius: 16px; border: 1px solid var(--border); display: flex; flex-direction: column; justify-content: flex-start; }
        .mvv-card-head { display: flex; align-items: flex-start; gap: 10px; margin-bottom: 14px; min-height: 52px; }
        .mvv-card-head h4 { font-size: 22px; margin: 0; color: #111113; line-height: 1.25; flex: 1; word-break: break-word; }
        .mvv-card-head svg { flex-shrink: 0; margin-top: 4px; }
        .partners-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 32px; }
        .partner-card { background: #fff; border: 1px solid var(--border); padding: 36px; border-radius: 18px; display: flex; gap: 24px; align-items: flex-start; }
        .partner-avatar { width: 150px; height: 150px; border-radius: 16px; overflow: hidden; flex-shrink: 0; position: relative; }

        /* FAQ & CNDs */
        .faq-grid { max-width: 860px; margin: 0 auto; display: grid; gap: 14px; }
        .faq-item { background: #fff; border: 1px solid var(--border); border-radius: 14px; padding: 22px 24px; cursor: pointer; transition: border-color 0.2s; }
        .faq-item:hover { border-color: #b8b5ad; }
        .cnd-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 18px; margin-top: 32px; }
        .cnd-card { background: #fff; border: 1px solid var(--border); padding: 22px; border-radius: 14px; text-decoration: none; color: inherit; display: flex; flex-direction: column; justify-content: space-between; transition: transform 0.2s, border-color 0.2s; }
        .cnd-card:hover { border-color: var(--accent); transform: translateY(-2px); }

        /* Footer */
        .footer-grid { display: grid; grid-template-columns: 1.4fr repeat(3,minmax(0,1fr)) 1.35fr; gap: 36px; margin-bottom: 50px; }

        /* Marquee */
        @keyframes marquee {
          0% { transform: translateX(0%); }
          100% { transform: translateX(-50%); }
        }
        .marquee-container {
          overflow: hidden;
          position: relative;
          width: 100%;
          display: flex;
          padding: 20px 0;
        }
        .marquee-track {
          display: flex;
          gap: 60px;
          align-items: center;
          white-space: nowrap;
          animation: marquee 30s linear infinite;
          width: max-content;
        }
        .marquee-track:hover {
          animation-play-state: paused;
        }

        @media (max-width: 1200px) {
          .page .nav-links { width: 100%; display: grid; grid-template-columns: repeat(2,minmax(0,1fr)); gap: 6px; }
          .page .nav-links a { display: flex; align-items: center; justify-content: center; text-align: center; min-height: 44px; padding: 6px; }
          .page button[aria-expanded="false"] + .nav-links { display: none; }
        }
        @media (min-width: 601px) and (max-width: 1150px) {
          .cnd-grid, .solutions-hub, .footer-grid { grid-template-columns: repeat(2, minmax(0,1fr)); }
          .footer-grid > :first-child { grid-column: 1 / -1; }
        }
        @media (min-width: 961px) and (max-width: 1200px) {
          .partner-card { flex-direction: column; }
        }
        @media (max-width: 960px) {

          h1 { font-size: 42px; line-height: 1.08; margin-bottom: 20px; }
          h2 { font-size: 34px; margin-bottom: 24px; }
          .solutions-hub { grid-template-columns: 1fr 1fr; }
          .impact-grid, .partners-grid, .mvv-grid { grid-template-columns: minmax(0,1fr); }
          .partner-card { flex-direction: column; align-items: center; text-align: center; }
          .impact-card, .stat-card { padding: 36px 20px; }
          nav { flex-direction: column; gap: 18px; }
          .nav-links { flex-wrap: wrap; justify-content: center; gap: 14px; }
        }

        @media (max-width: 600px) {
          .solutions-hub, .grid, .cnd-grid, .footer-grid { grid-template-columns: minmax(0,1fr); }
        }
      `}</style>

      <div className={styles.shell}>
        {/* Navigation */}
        <nav className={styles.navigation} aria-label="Principal" onKeyDown={event => {
          if (event.key === 'Escape' && menuOpen) {
            setMenuOpen(false);
            event.currentTarget.querySelector('button')?.focus();
          }
        }}>
          <Link href="/" aria-label="Privilege Contabilidade - Página Inicial">
            <Image
              src="/privilege-logo-colorida.svg"
              alt="Logotipo Privilege Contabilidade e Consultoria"
              width={180}
              height={45}
              priority
            />
          </Link>
          <button className={styles.menu} aria-controls="home-links" aria-expanded={menuOpen}
            onClick={() => setMenuOpen(!menuOpen)}>
            {menuOpen ? <X size={20} /> : <Menu size={20} />} Menu
          </button>
          <div id="home-links" className="nav-links" onClick={event => {
            if ((event.target as HTMLElement).closest('a')) setMenuOpen(false);
          }}>
            <details className="mais-servicos" onClick={e=>{if ((e.target as HTMLElement).closest("a")) e.currentTarget.open=false}}><summary className="nav-link">Serviços ▾</summary><div><a href="#solucoes">Nossas soluções</a><a href="/sobre-a-privilege">A Privilege</a><a href={"/"+hubs[0]}>Contabilidade</a><a href={"/"+hubs[1]}>Consultoria Empresarial</a><a href={"/"+hubs[2]}>BPO Financeiro</a><a href="/solucoes-por-segmento">Soluções por Segmento</a><a href="/cases-de-sucesso">Cases de Sucesso</a><a href="/conteudos">Conteúdos</a><a href="/ferramentas">Ferramentas</a></div></details>
            <Link href="/financas-pessoais" className="nav-link" style={{ color: 'var(--accent)', fontWeight: 700 }}>Finanças Pessoais</Link>
            <a href="#quem-somos" className="nav-link">Quem Somos</a>
            <a href="#cnds" className="nav-link">Certidões</a>
            <a href="#faq" className="nav-link">Dúvidas</a>
            <Link href="/agendar" className="nav-link">Agendar Reunião</Link>
            <Link href="/contato" className="nav-link">Contato</Link>
            <Link href="/login" className="client-btn">Área do Cliente</Link>
          </div>
        </nav><main>

        {/* Hero Section */}
        <section className={styles.intro}>
          <div>
            <span className={styles.location}>Francisco Beltrão · PR</span>
            <h1>{title}</h1>
            <p>{description}</p>
            <div className={styles.actions}>
            <Link className="hero-btn" href={"/"+hubs[1]}>Quero uma consultoria empresarial</Link>
            <Link className="hero-btn" href={"/"+hubs[0]}>Quero contratar a contabilidade</Link>
            <Link href="/agendar" className="hero-btn">
              Agendar uma reunião <ArrowRight size={18} aria-hidden="true" />
            </Link>
            <a
              href={whatsAppMainUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="hero-btn"
              style={{ background: '#fff', color: '#600000', border: '1px solid #600000' }}
              onClick={() => trackWhatsAppClick('Hero WhatsApp')}
            >
              <MessageCircle size={20} /> Falar no WhatsApp
            </a>
            </div>
          </div>
          <Arcos />
        </section>

        {/* Hub de Soluções Rápidas (4 Páginas Dedicadas de SEO) */}
        <section id="especialidades" style={{ margin: '10px 0 60px' }}>
          <div style={{ textAlign: 'center', marginBottom: '24px' }}>
            <span style={{ color: 'var(--accent)', fontSize: '14px', fontWeight: 700, letterSpacing: '0.1em', textTransform: 'uppercase' }}>
              Serviços
            </span>
            <h2 style={{ fontSize: '32px', margin: '6px 0 0' }}>Como podemos ajudar?</h2>
          </div>
          <div className="solutions-hub" style={{gridTemplateColumns:"repeat(auto-fit,minmax(min(100%,340px),1fr))",marginBottom:18}}>{(["Contabilidade","Consultoria"] as const).map((a,i)=><div className="hub-card" key={a}><h3>Privilege {a}</h3><p>{i?"Gestão financeira, planejamento e estratégias empresariais para melhorar resultados, recuperar a rentabilidade e fortalecer a tomada de decisões.":"Contabilidade estratégica, segurança tributária e eficiência operacional para o crescimento sustentável da sua empresa."}</p><div style={{display:"flex",gap:18,flexWrap:"wrap",marginTop:14}}><a href={"/"+hubs[i]}>Ver serviços →</a><a href={linkWa(phones[a],a)}>WhatsApp ↗</a></div></div>)}</div>
          <div className="solutions-hub">
            <Link href="/bpo-financeiro-francisco-beltrao" className="hub-card">
              <div>
                <svg className={styles.symbol} viewBox="0 0 32 32" aria-hidden="true">
                  <path d="M4 26V6M4 26H28M10 21V16M17 21V12M24 21V7" />
                </svg>
                <span className="hub-tag">Gestão Financeira</span>
                <h3 style={{ fontSize: '18px', fontWeight: 700, margin: '0 0 8px 0', color: '#111' }}>
                  BPO Financeiro
                </h3>
                <p style={{ fontSize: '15px', color: 'var(--text-light)', margin: 0, lineHeight: 1.5 }}>
                  Acompanhe o que sua empresa tem a pagar e a receber. Nossa equipe confere os lançamentos bancários todos os dias.
                </p>
              </div>
              <span style={{ fontSize: '14.5px', fontWeight: 600, color: 'var(--accent)', marginTop: '16px', display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                Ver BPO em Francisco Beltrão <ArrowRight size={14} />
              </span>
            </Link>

            <Link href="/planejamento-tributario" className="hub-card">
              <div>
                <svg className={styles.symbol} viewBox="0 0 32 32" aria-hidden="true">
                  <path d="M5 8l9 9 5-5 8 10M19 22h8v-8" />
                </svg>
                <span className="hub-tag">Redução de Custos</span>
                <h3 style={{ fontSize: '18px', fontWeight: 700, margin: '0 0 8px 0', color: '#111' }}>
                  Planejamento Tributário
                </h3>
                <p style={{ fontSize: '15px', color: 'var(--text-light)', margin: 0, lineHeight: 1.5 }}>
                  Compare o Simples Nacional, o Lucro Presumido e o Lucro Real com base nas receitas e despesas da sua empresa.
                </p>
              </div>
              <span style={{ fontSize: '14.5px', fontWeight: 600, color: 'var(--accent)', marginTop: '16px', display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                Ver Planejamento Fiscal <ArrowRight size={14} />
              </span>
            </Link>

            <Link href="/abertura-de-empresa-francisco-beltrao" className="hub-card">
              <div>
                <svg className={styles.symbol} viewBox="0 0 32 32" aria-hidden="true">
                  <path d="M7 28V4h13l6 6v18zM19 4v8h7M12 17h9M12 22h6" />
                </svg>
                <span className="hub-tag">Societário & CNPJ</span>
                <h3 style={{ fontSize: '18px', fontWeight: 700, margin: '0 0 8px 0', color: '#111' }}>
                  Abertura de Empresa
                </h3>
                <p style={{ fontSize: '15px', color: 'var(--text-light)', margin: 0, lineHeight: 1.5 }}>
                  Da elaboração do contrato social ao pedido de alvarás, orientamos cada etapa da abertura da sua empresa em Francisco Beltrão.
                </p>
              </div>
              <span style={{ fontSize: '14.5px', fontWeight: 600, color: 'var(--accent)', marginTop: '16px', display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                Abrir CNPJ em Beltrão <ArrowRight size={14} />
              </span>
            </Link>

            <Link href="/contabilidade-agronegocio" className="hub-card">
              <div>
                <svg className={styles.symbol} viewBox="0 0 32 32" aria-hidden="true">
                  <path d="M16 28V16Q3 16 4 5Q16 5 16 16Q16 5 28 5Q28 16 16 16M4 26q12-9 24 0" />
                </svg>
                <span className="hub-tag">Produtor Rural</span>
                <h3 style={{ fontSize: '18px', fontWeight: 700, margin: '0 0 8px 0', color: '#111' }}>
                  Contabilidade Agro & LCDPR
                </h3>
                <p style={{ fontSize: '15px', color: 'var(--text-light)', margin: 0, lineHeight: 1.5 }}>
                  Organize os registros da atividade rural, prepare a declaração do ITR e planeje a sucessão da propriedade com sua família.
                </p>
              </div>
              <span style={{ fontSize: '14.5px', fontWeight: 600, color: 'var(--accent)', marginTop: '16px', display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                Ver Soluções para o Agro <ArrowRight size={14} />
              </span>
            </Link>
          </div>

          {/* Destaque Controle de Finanças Pessoais (PF) */}
          <div
            id="pessoal"
            style={{
              marginTop: 22,
              background: '#ffffff',
              border: '1px solid var(--border)',
              borderLeft: '5px solid var(--accent)',
              borderRadius: 18,
              padding: '28px 32px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: 24,
              boxShadow: '0 8px 24px -12px rgba(20,20,22,0.08)',
            }}
          >
            <div style={{ flex: '1 1 420px' }}>
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8, marginBottom: 8, flexWrap: 'wrap' }}>
                <span className="hub-tag" style={{ marginBottom: 0 }}>Novo · Pessoa Física (PF)</span>
                <span style={{ fontSize: 12, fontWeight: 700, padding: '2px 10px', borderRadius: 99, background: 'rgba(21,128,61,0.09)', color: '#116532' }}>
                  7 dias grátis · a partir de R$ 29,90/mês (anual) ou R$ 39,90/mês
                </span>
              </div>
              <h3 style={{ fontSize: 24, margin: '0 0 8px', color: '#111113' }}>
                Controle de Finanças Pessoais pelo WhatsApp + IA
              </h3>
              <p style={{ fontSize: 15.5, color: 'var(--text-light)', margin: '0 0 14px', lineHeight: 1.55 }}>
                Separe as contas pessoais das despesas da empresa. Envie um áudio, uma mensagem ou a foto de um cupom pelo WhatsApp. Acompanhe gastos, cartões e investimentos e reúna os recibos na <strong>Pasta do IRPF</strong>.
              </p>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, fontSize: 13.5, fontWeight: 600, color: '#3f3f46' }}>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}><CheckCircle2 size={15} color="var(--accent)" /> Áudio e Foto no WhatsApp</span>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}><CheckCircle2 size={15} color="var(--accent)" /> Conciliação de Extrato com IA</span>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}><CheckCircle2 size={15} color="var(--accent)" /> Investimentos & Rendimentos</span>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}><CheckCircle2 size={15} color="var(--accent)" /> Pasta IRPF com PDF</span>
              </div>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, alignItems: 'flex-start', maxWidth: '100%', minWidth: 0 }}>
              <Link href="/financas-pessoais" className="hero-btn" style={{ padding: '14px 26px', fontSize: 15 }}>
                Conhecer e Testar Grátis <ArrowRight size={17} />
              </Link>
              <span style={{ fontSize: 12.5, color: 'var(--text-light)' }}>
                Acesso imediato no celular e computador · Sem cartão agora
              </span>
            </div>
          </div>
        </section>

        {/* Impact Section */}
        <div id="resultados" className="impact-grid">
          <div className="impact-card">
            <div className={styles.bars} aria-hidden="true">
              {[18,32,26,48,40,65,52,72,88,78,100].map((height,i) => (
                <i key={i} style={{ height: height + '%', animationDelay: `${i * 80}ms, ${850 + i * 240}ms` }} />
              ))}
            </div>
            <span style={{ color: 'rgba(255,255,255,0.7)', fontSize: 14.5, letterSpacing: '0.15em', textTransform: 'uppercase' }}>
              Resultados Alcançados
            </span>
            <div style={{ fontSize: '56px', fontWeight: 700, margin: '12px 0', letterSpacing: '-0.02em' }}>
              R$ 10 Mi+
            </div>
            <p style={{ fontSize: '18px', lineHeight: 1.4, color: 'rgba(255,255,255,0.9)' }}>
              Em crédito facilitado e novas linhas de financiamento estruturadas para nossos clientes.
            </p>
          </div>
          <div className="stat-card">
            <h3 style={{ fontSize: 26, marginBottom: 20 }}>O que fazemos pela sua empresa</h3>
            <div style={{ display: 'grid', gap: 18 }}>
              {[
                { title: 'Contabilidade e impostos', desc: 'Registramos as operações da empresa, calculamos os tributos e preparamos a folha de pagamento.' },
                { title: 'Gestão financeira terceirizada', desc: 'Acompanhamos pagamentos e recebimentos e conferimos os lançamentos com o extrato bancário.' },
                { title: 'Planejamento tributário', desc: 'Comparamos os regimes tributários e explicamos como cada um afeta os custos da empresa.' },
              ].map(f => (
                <div key={f.title} style={{ display: 'flex', alignItems: 'flex-start', gap: 14 }}>
                  <CheckCircle2 size={22} color="var(--accent)" style={{ marginTop: 2, flexShrink: 0 }} />
                  <div>
                    <div style={{ fontWeight: 600, fontSize: '16px' }}>{f.title}</div>
                    <p style={{ margin: 0, fontSize: '15.5px', color: 'var(--text-light)' }}>{f.desc}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Services Switcher */}
        <section id="solucoes" style={{ padding: '80px 0', borderTop: '1px solid var(--border)' }}>
          <div style={{ textAlign: 'center' }}>
            <span style={{ color: 'var(--accent)', fontSize: '14.5px', fontWeight: 700, letterSpacing: '0.12em', textTransform: 'uppercase', display: 'inline-block', marginBottom: '8px' }}>
              Catálogo de Serviços Completo
            </span>
            <h2>Nossas Soluções</h2>
            <p style={{ fontSize: '18px', color: 'var(--text-light)', maxWidth: '680px', margin: '0 auto 36px' }}>
              Escolha uma área para conhecer os serviços e ver quais tarefas nossa equipe pode assumir.
            </p>
          </div>

          <div className="tabs-wrapper">
            <div className="tabs-container">
              <button
                className={`tab-btn ${activeTab === 'contabilidade' ? 'active' : ''}`}
                aria-pressed={activeTab === 'contabilidade'}
                onClick={() => setActiveTab('contabilidade')}
              >
                Contabilidade & Fiscal
              </button>
              <button
                className={`tab-btn ${activeTab === 'consultoria' ? 'active' : ''}`}
                aria-pressed={activeTab === 'consultoria'}
                onClick={() => setActiveTab('consultoria')}
              >
                Consultoria & Gestão
              </button>
            </div>
          </div>

          <div key={activeTab} className={`grid ${styles.services}`}>
            {currentServices.map(s => (
              <div key={s.title} className="card">
                <h3 style={{ fontSize: 22, marginBottom: 14 }}>{s.title}</h3>
                <p style={{ fontSize: 15, color: 'var(--text-light)', lineHeight: 1.6 }}>{s.desc}</p>
                <ul className="item-list">
                  {s.items.map(item => (
                    <li key={item}>
                      <CheckCircle2 size={16} color="var(--accent)" style={{ flexShrink: 0 }} /> {item}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </section>

        {/* Quem Somos */}
        <section id="quem-somos" style={{ padding: '90px 0', borderTop: '1px solid var(--border)', position: 'relative', overflow: 'hidden' }}>
          <Image
            src="/team_meeting.png"
            alt="Equipe de consultores e contadores da Privilege em reunião estratégica"
            fill
            sizes="100vw"
            style={{ objectFit: 'cover', zIndex: -1, opacity: 0.05 }}
          />
          <div className={styles.story} style={{ marginBottom: '48px' }}>
            <span style={{ color: 'var(--accent)', fontSize: 14.5, fontWeight: 600, letterSpacing: '0.12em', textTransform: 'uppercase', display: 'block', marginBottom: 10 }}>
              Quem Somos
            </span>
            <h2 style={{ fontSize: 36, marginBottom: 24, lineHeight: 1.15 }}>
              Contabilidade e gestão para o dia a dia da sua empresa
            </h2>
            <p style={{ fontSize: 17, color: 'var(--text-light)', marginBottom: 18, lineHeight: 1.75 }}>
              A <strong>Privilege Contabilidade e Consultoria</strong> nasceu em 2018, em Francisco Beltrão (PR). Desde então, atendemos empresas da região e de todo o Brasil, da abertura do CNPJ à gestão das finanças.
            </p>
            <p style={{ fontSize: 17, color: 'var(--text-light)', lineHeight: 1.75 }}>
              Nosso trabalho começa com perguntas que fazem parte da rotina de quem empreende. Quanto sobra depois de pagar as contas? Quais custos aumentaram? Usamos os dados da sua empresa para explicar os resultados e ajudar você a planejar os próximos passos.
            </p>
          </div>

          {/* Como trabalhamos */}
          <div style={{ marginBottom: '56px' }}>
            <h3 style={{ fontSize: 26, marginBottom: 10 }}>Nossos Pilares de Atuação</h3>
            <p style={{ fontSize: 16, color: 'var(--text-light)', marginBottom: 28 }}>
              Três princípios orientam nosso trabalho, da conferência de um documento à análise dos resultados da sua empresa.
            </p>
            <div className="mvv-grid">
              <div className="mvv-card">
                <div className="mvv-card-head">
                  <CheckCircle2 size={20} color="var(--accent)" style={{ flexShrink: 0, marginTop: 4 }} />
                  <h3 style={{ fontSize: 19, margin: 0, color: '#000' }}>Segurança e Confiança</h3>
                </div>
                <p style={{ fontSize: 15, color: 'var(--text-light)', lineHeight: 1.65, margin: 0 }}>
                  Conferimos os registros contábeis, acompanhamos os prazos e orientamos sua equipe sobre as obrigações fiscais e societárias.
                </p>
              </div>

              <div className="mvv-card">
                <div className="mvv-card-head">
                  <CheckCircle2 size={20} color="var(--accent)" style={{ flexShrink: 0, marginTop: 4 }} />
                  <h3 style={{ fontSize: 19, margin: 0, color: '#000' }}>Inteligência Estratégica</h3>
                </div>
                <p style={{ fontSize: 15, color: 'var(--text-light)', lineHeight: 1.65, margin: 0 }}>
                  Analisamos receitas, custos e despesas para mostrar onde a empresa ganha dinheiro e quais gastos merecem atenção.
                </p>
              </div>

              <div className="mvv-card">
                <div className="mvv-card-head">
                  <CheckCircle2 size={20} color="var(--accent)" style={{ flexShrink: 0, marginTop: 4 }} />
                  <h3 style={{ fontSize: 19, margin: 0, color: '#000' }}>Pessoas e Excelência</h3>
                </div>
                <p style={{ fontSize: 15, color: 'var(--text-light)', lineHeight: 1.65, margin: 0 }}>
                  Nossa equipe reúne cerca de 30 profissionais. Trabalhamos em contato com você para entender a rotina da empresa e esclarecer dúvidas ao longo do mês.
                </p>
              </div>
            </div>
          </div>

          {/* Quem dirige a Privilege */}
          <div className={styles.story} style={{ marginBottom: '44px' }}>
            <h3 style={{ fontSize: 26, marginBottom: 14 }}>Conheça quem está à frente da Privilege</h3>
            <p style={{ fontSize: 16.5, color: 'var(--text-light)', marginBottom: 14, lineHeight: 1.75 }}>
              Na Privilege, <strong>Marcos Cancelier</strong> dirige a Contabilidade e <strong>Mauricio Matheus Cielo</strong> dirige a Consultoria Empresarial e Financeira.
            </p>
            <p style={{ fontSize: 16.5, color: 'var(--text-light)', lineHeight: 1.75 }}>
              A integração entre contabilidade e consultoria ajuda a avaliar, por exemplo, como uma nova contratação afeta a folha de pagamento e o caixa dos próximos meses.
            </p>
          </div>

          {/* Cards dos Sócios com Fotos Reais e CRC-PR */}
          <div className="partners-grid" style={{ marginBottom: '60px' }}>
            {/* Marcos Cancelier */}
            <div className="partner-card">
              <div className="partner-avatar">
                <Image
                  src="/site/marcos.webp"
                  alt="Marcos Cancelier — Diretor de Contabilidade (CRC-PR 062232/O-1)"
                  width={150}
                  height={150}
                  sizes="(max-width: 768px) 120px, 150px"
                  style={{ width: '100%', height: '100%', objectFit: 'cover', objectPosition: 'center 25%' }}
                />
              </div>
              <div style={{ flex: 1 }}>
                <h3 style={{ fontSize: 22, marginBottom: 4 }}><a href="/marcos" style={{color:"inherit"}}>Marcos Cancelier</a></h3>
                <p style={{ fontWeight: 600, color: 'var(--accent)', fontSize: 15.5, marginBottom: 4 }}>
                  Diretor de Contabilidade · CRC-PR 062232/O-1
                </p>
                <a
                  href="https://instagram.com/marcos.cancelier"
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{ display: 'inline-block', color: 'var(--text-light)', fontSize: '14.5px', marginBottom: '14px', textDecoration: 'none' }}
                >
                  @marcos.cancelier ↗
                </a>
                <p style={{ fontSize: 15.5, color: 'var(--text-light)', lineHeight: 1.6, margin: 0 }}>
                  {bios[0]}
                </p>
              </div>
            </div>

            {/* Mauricio Matheus Cielo */}
            <div className="partner-card">
              <div className="partner-avatar">
                <Image
                  src="/site/mauricio.webp"
                  alt="Mauricio Matheus Cielo — Diretor de Consultoria (CRC-PR 082974/O-7)"
                  width={150}
                  height={150}
                  sizes="(max-width: 768px) 120px, 150px"
                  style={{ width: '100%', height: '100%', objectFit: 'cover', objectPosition: 'center center' }}
                />
              </div>
              <div style={{ flex: 1 }}>
                <h3 style={{ fontSize: 22, marginBottom: 4 }}><a href="/mauricio-cielo" style={{color:"inherit"}}>Mauricio Matheus Cielo</a></h3>
                <p style={{ fontWeight: 600, color: 'var(--accent)', fontSize: 15.5, marginBottom: 4 }}>
                  Diretor de Consultoria · CRC-PR 082974/O-7
                </p>
                <a
                  href="https://instagram.com/mauricio.cielo"
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{ display: 'inline-block', color: 'var(--text-light)', fontSize: '14.5px', marginBottom: '14px', textDecoration: 'none' }}
                >
                  @mauricio.cielo ↗
                </a>
                <p style={{ fontSize: 15.5, color: 'var(--text-light)', lineHeight: 1.6, margin: 0 }}>
                  {bios[1]}
                </p>
              </div>
            </div>
          </div>

          {/* Missão, Visão e Valores */}
          <div style={{ marginTop: '60px' }}>
            <h2 style={{ fontSize: 30, marginBottom: '30px' }}>Missão, Visão e Valores</h2>
            <div className="mvv-grid">
              <div className="mvv-card">
                <div className="mvv-card-head" style={{ minHeight: '52px' }}>
                  <h3 style={{ fontSize: 19, margin: 0 }}>Missão</h3>
                </div>
                <p style={{ fontSize: 15, color: 'var(--text-light)', lineHeight: 1.65, margin: 0 }}>
                  Ajudar nossos clientes a crescer com as contas em ordem, os impostos planejados e informações claras para decidir.
                </p>
              </div>
              <div className="mvv-card">
                <div className="mvv-card-head" style={{ minHeight: '52px' }}>
                  <h3 style={{ fontSize: 19, margin: 0 }}>Visão</h3>
                </div>
                <p style={{ fontSize: 15, color: 'var(--text-light)', lineHeight: 1.65, margin: 0 }}>
                  Nos próximos cinco anos, queremos ser uma referência em contabilidade em Francisco Beltrão pela qualidade das orientações e pela confiança dos clientes.
                </p>
              </div>
              <div className="mvv-card">
                <div className="mvv-card-head" style={{ minHeight: '52px' }}>
                  <h3 style={{ fontSize: 19, margin: 0 }}>Valores</h3>
                </div>
                <p style={{ fontSize: 15, color: 'var(--text-light)', lineHeight: 1.65, margin: 0 }}>
                  Agimos com ética, assumimos responsabilidade pelo que entregamos e buscamos formas mais simples e sustentáveis de organizar o trabalho.
                </p>
              </div>
            </div>
          </div>

          {/* Onde Estamos com NAP em Texto + Telefone Clicável + Mapa da Empresa */}
          <div style={{ marginTop: '70px' }}>
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', gap: '10px', marginBottom: '28px' }}>
              <h2 style={{ fontSize: 30, margin: 0 }}>Onde Estamos em Francisco Beltrão</h2>
              <a
                href={GOOGLE_MAPS_URL}
                target="_blank"
                rel="noopener noreferrer"
                style={{
                  color: 'var(--accent)',
                  fontWeight: 600,
                  fontSize: '15.5px',
                  textDecoration: 'none',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                }}
              >
                Ver rota no Google Maps <ExternalLink size={14} />
              </a>
            </div>

            {/* Bloco NAP Visível com links tel: e mailto: */}
            <div style={{ background: 'var(--bg-card, #fff)', border: '1px solid var(--border)', borderRadius: '16px', padding: '24px 28px', marginBottom: '24px', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 280px), 1fr))', gap: '20px 24px', fontSize: '15.5px' }}>
              <div style={{ display: 'flex', alignItems: 'flex-start', gap: '12px', minWidth: 0 }}>
                <MapPin size={22} color="var(--accent)" style={{ flexShrink: 0, marginTop: 2 }} />
                <div>
                  <strong>Endereço Comercial</strong>
                  <div style={{ color: 'var(--text-light)' }}>Rua Pará, nº 127, Sala 03, Centro</div>
                  <div style={{ color: 'var(--text-light)' }}>Francisco Beltrão – PR, <span style={{ whiteSpace: 'nowrap' }}>CEP 85601-290</span></div>
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'flex-start', gap: '12px', minWidth: 0 }}>
                <Phone size={22} color="var(--accent)" style={{ flexShrink: 0, marginTop: 2 }} />
                <div>
                  <strong>Telefone & WhatsApp</strong>
                  <div>
                    <a href="tel:+554630351018" style={{ color: 'var(--accent)', fontWeight: 600, textDecoration: 'none' }}>
                      (46) 3035-1018
                    </a>
                  </div>
                  <div style={{ color: 'var(--text-light)' }}>Atendimento presencial e online</div>
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'flex-start', gap: '12px', minWidth: 0 }}>
                <Mail size={22} color="var(--accent)" style={{ flexShrink: 0, marginTop: 2 }} />
                <div style={{ minWidth: 0 }}>
                  <strong>E-mail Corporativo</strong>
                  <div>
                    <a href="mailto:contato@privilegecontabilidade.cnt.br" style={{ color: 'var(--text-light)', textDecoration: 'underline' }}>
                      contato@<wbr />privilegecontabilidade.cnt.br
                    </a>
                  </div>
                  <div style={{ color: 'var(--text-light)' }}>Privilege Consultoria Ltda</div>
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'flex-start', gap: '12px', minWidth: 0 }}>
                <Clock size={22} color="var(--accent)" style={{ flexShrink: 0, marginTop: 2 }} />
                <div>
                  <strong>Horário de Funcionamento</strong>
                  <div style={{ color: 'var(--text-light)' }}>Segunda a Sexta-feira</div>
                  <div style={{ color: 'var(--text-light)' }}>08:00 às 18:00</div>
                </div>
              </div>
            </div>

            <div style={{ borderRadius: '16px', overflow: 'hidden', border: '1px solid var(--border)', height: '460px' }}>
              <StoreLocator />
            </div>
          </div>

          {/* Parceiros Institucionais */}
          <div style={{ marginTop: '70px' }}>
            <h3 style={{ fontSize: 26, marginBottom: '24px', textAlign: 'center' }}>
              Parceiros & Ecossistema de Integrações
            </h3>
            <div className="marquee-container">
              <div className="marquee-track">
                {[...Array(2)].map((_, i) => (
                  <div key={i} style={{ display: 'flex', gap: '60px', alignItems: 'center', flexShrink: 0 }}>
                    <a href="https://ademicon.com.br" target="_blank" rel="noopener noreferrer" aria-label="Ademicon Consórcios">
                      <Image src="/ademicon.svg" alt="Logotipo Ademicon Consórcio e Investimento" width={150} height={50} style={{ objectFit: 'contain' }} />
                    </a>
                    <a href="https://www.evolua.coop.br/" target="_blank" rel="noopener noreferrer" aria-label="Evolua Energia">
                      <Image src="/logo-evolua.svg" alt="Logotipo Cooperativa Evolua Energia" width={150} height={50} style={{ objectFit: 'contain' }} />
                    </a>
                    <a href="https://okton.com.br/" target="_blank" rel="noopener noreferrer" aria-label="Okton Consultoria" style={{ background: '#0A2540', padding: '10px 20px', borderRadius: '12px', display: 'inline-flex', alignItems: 'center' }}>
                      <Image src="/okton.png" alt="Logotipo Okton Consultoria Empresarial" width={130} height={40} style={{ objectFit: 'contain' }} />
                    </a>
                    <a href="https://www.omie.com.br/" target="_blank" rel="noopener noreferrer" aria-label="Omie ERP">
                      <Image src="/logo-omie.webp" alt="Logotipo Omie Sistema de Gestão ERP em Nuvem" width={150} height={50} style={{ objectFit: 'contain' }} />
                    </a>
                    <a href="https://www.bling.com.br/" target="_blank" rel="noopener noreferrer" aria-label="Bling Gestão">
                      <Image src="/bling.svg" alt="Logotipo Bling Sistema de Gestão Empresarial" width={150} height={50} style={{ objectFit: 'contain' }} />
                    </a>
                    <a href="https://sebraepr.com.br/" target="_blank" rel="noopener noreferrer" aria-label="Sebrae Paraná">
                      <Image src="/logo-sebrae.svg" alt="Logotipo Sebrae Paraná" width={150} height={50} style={{ objectFit: 'contain' }} />
                    </a>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* Emissão Rápida de Certidões (CNDs) */}
        <section id="cnds" style={{ padding: '80px 0', borderTop: '1px solid var(--border)' }}>
          <div style={{ textAlign: 'center', maxWidth: '700px', margin: '0 auto 30px' }}>
            <h2 style={{ fontSize: 30, marginBottom: 12 }}>Emissão Rápida de Certidões (CNDs)</h2>
            <p style={{ fontSize: 16, color: 'var(--text-light)' }}>
              Escolha a certidão para consultar a situação fiscal da sua empresa ou emitir o documento no site do órgão responsável.
            </p>
          </div>
          <div className="cnd-grid">
            {cnds.map(cnd => (
              <a key={cnd.label} href={cnd.url} target="_blank" rel="noopener noreferrer" className="cnd-card">
                <span style={{ fontWeight: 600, fontSize: 15.5, marginBottom: 12 }}>{cnd.label}</span>
                <span style={{ fontSize: 14, color: 'var(--accent)', display: 'flex', alignItems: 'center', gap: 4, fontWeight: 500 }}>
                  Acessar portal oficial <ExternalLink size={12} />
                </span>
              </a>
            ))}
          </div>
        </section>

        {/* Impostômetro com Lazy Loading */}
        <section id="impostometro" style={{ padding: '80px 0', textAlign: 'center', borderTop: '1px solid var(--border)' }}>
          <h2 style={{ fontSize: 30, marginBottom: 16 }}>Acompanhe o Impostômetro Brasileiro</h2>
          <p style={{ fontSize: 15, color: 'var(--text-light)', maxWidth: '600px', margin: '0 auto 28px' }}>
            O Impostômetro estima, em tempo real, quanto os brasileiros já pagaram em tributos federais, estaduais e municipais neste ano.
          </p>
          <div style={{ display: 'inline-block', maxWidth: '100%', overflowX: 'auto', background: '#fff', padding: '10px', borderRadius: '16px', border: '1px solid var(--border)' }}>
            <iframe
              id="impostometro-widget"
              title="Widget do Impostômetro do IBPT"
              src="https://impostometro.com.br/widget/contador/"
              width="728"
              height="228"
              scrolling="no"
              loading="lazy"
              style={{ border: 'none', maxWidth: '100%', display: 'block' }}
            ></iframe>
          </div>
        </section>

        {/* Perguntas Frequentes (FAQ) */}
        {children}
        <section id="faq" style={{ padding: '80px 0', borderTop: '1px solid var(--border)' }}>
          <div style={{ textAlign: 'center', maxWidth: '700px', margin: '0 auto 40px' }}>
            <h2 style={{ fontSize: 30, marginBottom: 12 }}>Dúvidas Frequentes</h2>
            <p style={{ fontSize: 16, color: 'var(--text-light)' }}>
              Veja como funciona o atendimento, o que está incluído no BPO financeiro e como trocar de contador.
            </p>
          </div>
          <div className="faq-grid">
            {faqs.map((faq, idx) => (
              <div
                key={faq.q}
                className="faq-item"
              >
                <button className={styles.question} aria-expanded={openFaq === idx}
                  onClick={() => setOpenFaq(openFaq === idx ? null : idx)}>
                  <span style={{ fontWeight: 600, fontSize: 16 }}>{faq.q}</span>
                  <ChevronDown
                    size={20}
                    style={{
                      transform: openFaq === idx ? 'rotate(180deg)' : 'none',
                      transition: 'transform 0.2s',
                      color: 'var(--accent)',
                      flexShrink: 0,
                    }}
                  />
                </button>
                {openFaq === idx && (
                  <p style={{ marginTop: 14, fontSize: 14.5, color: 'var(--text-light)', lineHeight: 1.65 }}>
                    {faq.a}
                  </p>
                )}
              </div>
            ))}
          </div>
        </section>

        {/* Contato CTA */}
        <section
          id="contato"
          style={{
            padding: 'clamp(40px, 6vw, 80px) clamp(16px, 3vw, 40px)',
            background: 'linear-gradient(125deg, #390006, #700711, #400007)',
            color: '#fff',
            borderRadius: '32px',
            textAlign: 'center',
            margin: '60px 0',
          }}
        >
          <svg className={styles.waves} aria-hidden="true" viewBox="0 0 1100 400" preserveAspectRatio="none">
            {Array.from({ length: 14 }, (_,i) => (
              <path key={i} pathLength="1" style={{ animationDelay: i * 65 + 'ms' }}
                d={`M-30 ${48+i*13} Q110 ${-40+i*20} 210 380 T900 335 Q970 ${i*19} 1150 ${45+i*15}`} />
            ))}
          </svg>
          <h2 style={{ fontSize: 'clamp(25px, 4vw, 36px)', marginBottom: 16, color: '#fff' }}>
            Qual é o próximo passo da sua empresa?
          </h2>
          <p style={{ fontSize: 18, color: '#d4d4d4', marginBottom: 36, maxWidth: '580px', margin: '0 auto 36px', lineHeight: 1.6 }}>
            Agende uma conversa gratuita com Marcos Cancelier e Mauricio Matheus Cielo. Conte o que mais preocupa você hoje para avaliarmos juntos as finanças e os impostos da sua empresa.
          </p>
          <div style={{ display: 'flex', gap: '16px', justifyContent: 'center', flexWrap: 'wrap' }}>
            <a
              href={whatsAppMainUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="hero-btn"
              style={{ background: '#fff', color: '#600000' }}
              onClick={() => trackWhatsAppClick('Footer CTA WhatsApp')}
            >
              <MessageCircle size={20} /> Falar com um Consultor no WhatsApp
            </a>
            <a
              href="tel:+554630351018"
              className="hero-btn"
              style={{ background: 'transparent', color: '#fff', border: '1px solid rgba(255,255,255,0.4)' }}
            >
              <Phone size={18} /> Ligar: (46) 3035-1018
            </a>
          </div>
        </section></main>
      </div>

      {/* Footer com NAP em Plain Text e Links Clicáveis */}
      <footer id="rodape" style={{ padding: '70px 0 35px', background: '#111', color: '#fff' }}>
        <div className={styles.shell}>
          <div className="footer-grid">
            <div>
              <Image
                src="/privilege-logo-colorida.svg"
                alt="Privilege Contabilidade e Consultoria"
                width={170}
                height={42}
                style={{ marginBottom: '20px', filter: 'brightness(0) invert(1)' }}
              />
              <p style={{ fontSize: '15px', color: '#a3a3a3', maxWidth: '280px', marginBottom: 20, lineHeight: 1.6 }}>
                Contabilidade, consultoria e gestão financeira em Francisco Beltrão (PR), com atendimento online em todo o Brasil.
              </p>
              <div style={{ display: 'flex', gap: '16px', flexWrap: 'wrap' }}>
                <a
                  href="https://instagram.com/privilegefb"
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{ color: '#fff', fontSize: '14.5px', textDecoration: 'none' }}
                >
                  Instagram
                </a>
                <a
                  href="https://www.linkedin.com/company/privilege-assessoria-cont%C3%A1bil/"
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{ color: '#fff', fontSize: '14.5px', textDecoration: 'none' }}
                >
                  LinkedIn
                </a>
                <a
                  href={GOOGLE_MAPS_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{ color: '#fff', fontSize: '14.5px', textDecoration: 'none' }}
                >
                  Google Maps
                </a>
              </div>
            </div>

            <div>
              <h3 style={{ fontWeight: 600, marginBottom: '18px', fontSize: '14.5px', textTransform: 'uppercase', letterSpacing: '0.05em', color: '#fff' }}>
                Serviços Focados
              </h3>
              <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'grid', gap: '10px' }}>
                <li><Link href="/bpo-financeiro-francisco-beltrao" style={{ color: '#a3a3a3', fontSize: '15px', textDecoration: 'none' }}>BPO Financeiro</Link></li>
                <li><Link href="/planejamento-tributario" style={{ color: '#a3a3a3', fontSize: '15px', textDecoration: 'none' }}>Planejamento Tributário</Link></li>
                <li><Link href="/abertura-de-empresa-francisco-beltrao" style={{ color: '#a3a3a3', fontSize: '15px', textDecoration: 'none' }}>Abertura de Empresa</Link></li>
                <li><Link href="/contabilidade-agronegocio" style={{ color: '#a3a3a3', fontSize: '15px', textDecoration: 'none' }}>Contabilidade Agro (LCDPR)</Link></li>
              </ul>
            </div>

            <div>
              <h3 style={{ fontWeight: 600, marginBottom: '18px', fontSize: '14.5px', textTransform: 'uppercase', letterSpacing: '0.05em', color: '#fff' }}>
                Institucional
              </h3>
              <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'grid', gap: '10px' }}>
                <li><a href="#quem-somos" style={{ color: '#a3a3a3', fontSize: '15px', textDecoration: 'none' }}>Quem Somos</a></li>
                <li><Link href="/contato" style={{ color: '#a3a3a3', fontSize: '15px', textDecoration: 'none' }}>Contato e Localização</Link></li>
                <li><Link href="/login" style={{ color: '#a3a3a3', fontSize: '15px', textDecoration: 'none' }}>Área do Cliente</Link></li>
                <li><Link href="/privacidade" style={{ color: '#a3a3a3', fontSize: '15px', textDecoration: 'none' }}>Política de Privacidade</Link></li>
                <li><Link href="/termos" style={{ color: '#a3a3a3', fontSize: '15px', textDecoration: 'none' }}>Termos de Uso</Link></li>
              </ul>
            </div>

            <div>
              <h3 style={{ fontWeight: 600, marginBottom: '18px', fontSize: '14.5px', textTransform: 'uppercase', letterSpacing: '0.05em', color: '#fff' }}>
                Utilidades
              </h3>
              <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'grid', gap: '10px' }}>
                <li><a href="#cnds" style={{ color: '#a3a3a3', fontSize: '15px', textDecoration: 'none' }}>Certidões Negativas (CND)</a></li>
                <li><a href="#faq" style={{ color: '#a3a3a3', fontSize: '15px', textDecoration: 'none' }}>Dúvidas Frequentes</a></li>
                <li><a href="#impostometro" style={{ color: '#a3a3a3', fontSize: '15px', textDecoration: 'none' }}>Impostômetro Nacional</a></li>
              </ul>
            </div>

            <div>
              <h3 style={{ fontWeight: 600, marginBottom: '18px', fontSize: '14.5px', textTransform: 'uppercase', letterSpacing: '0.05em', color: '#fff' }}>
                Fale Conosco
              </h3>
              <div style={{ fontSize: '15px', color: '#a3a3a3', lineHeight: 1.6, display: 'grid', gap: '8px' }}>
                <div>
                  <strong>Telefone:</strong>{' '}
                  <a href="tel:+554630351018" style={{ color: '#fff', textDecoration: 'none' }}>
                    (46) 3035-1018
                  </a>
                </div>
                <div>
                  <strong>WhatsApp:</strong>{' '}
                  <a
                    href={whatsAppMainUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{ color: '#fff', textDecoration: 'none' }}
                    onClick={() => trackWhatsAppClick('Footer WhatsApp Link')}
                  >
                    (46) 3035-1018
                  </a>
                </div>
                <div>
                  <strong>E-mail:</strong>{' '}
                  <a href="mailto:contato@privilegecontabilidade.cnt.br" style={{ color: '#a3a3a3', textDecoration: 'underline' }}>
                    contato@privilegecontabilidade.cnt.br
                  </a>
                </div>
                <div><strong>Horário:</strong> Seg. a Sex. das 08h às 18h</div>
              </div>
            </div>
          </div>

          {/* NAP (Name, Address, Phone) em Texto Puro e Clicável */}
          <div style={{ borderTop: '1px solid rgba(255,255,255,0.1)', paddingTop: '28px', marginBottom: '24px', fontSize: '14.5px', color: '#888', lineHeight: 1.7 }}>
            <p style={{ margin: 0 }}>
              <strong style={{ color: '#d4d4d4' }}>Privilege Contabilidade e Consultoria</strong> · Razão Social: PRIVILEGE CONSULTORIA LTDA · CNPJ: 58.033.979/0001-84 · Responsáveis Técnicos: Marcos Cancelier (CRC-PR 062232/O-1) e Mauricio Matheus Cielo (CRC-PR 082974/O-7)<br />
              <span style={{ color: '#fff' }}>Rua Pará, 127, Sala 03 – Centro, Francisco Beltrão – PR, CEP 85601-290</span> · Telefone:{' '}
              <a href="tel:+554630351018" style={{ color: '#fff', textDecoration: 'none' }}>
                (46) 3035-1018
              </a>{' '}
              · E-mail:{' '}
              <a href="mailto:contato@privilegecontabilidade.cnt.br" style={{ color: '#a3a3a3', textDecoration: 'underline' }}>
                contato@privilegecontabilidade.cnt.br
              </a>
            </p>
          </div>

          <div style={{ borderTop: '1px solid rgba(255,255,255,0.06)', paddingTop: '20px', display: 'flex', justifyContent: 'space-between', color: '#a3a3a3', fontSize: '14px', flexWrap: 'wrap', gap: 14 }}>
            <div>© {new Date().getFullYear()} Privilege Contabilidade e Consultoria. Todos os direitos reservados.</div>
            <div style={{ display: 'flex', gap: '20px', flexWrap: 'wrap' }}>
              <Link href="/contato" style={{ color: '#a3a3a3', textDecoration: 'none' }}>Contato</Link>
              <Link href="/termos" style={{ color: '#a3a3a3', textDecoration: 'none' }}>Termos de Uso</Link>
              <Link href="/privacidade" style={{ color: '#a3a3a3', textDecoration: 'none' }}>Privacidade (LGPD)</Link>
              <a href="/sitemap.xml" style={{ display:"inline-flex", minHeight:28, color: '#a3a3a3', textDecoration: 'none' }}>Mapa do Site</a>
              <a href="/llms.txt" style={{ display:"inline-flex", minHeight:28, color: '#a3a3a3', textDecoration: 'none' }}>llms.txt</a>
            </div>
          </div>
        </div>
        <div className="pv pv-preferencias"><Privacidade/></div>
      </footer>

      <PopupInicial canal={linkWa(phones.Consultoria,"Consultoria")} />
    </div>
  );
}
