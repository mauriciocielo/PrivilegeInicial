import type { Metadata } from 'next';
import Link from 'next/link';
import { BookOpen } from 'lucide-react';
import { VERSICULOS } from '../../../lib/leo-versiculos-dados';

export const metadata: Metadata = {
  title: 'Versículo do dia — Privilege Léo',
  description: 'Como funciona o versículo do dia e a meditação opcionais do Privilege Léo, e os créditos da Bíblia Livre.',
  alternates: { canonical: 'https://privilegecontabilidade.cnt.br/financas-pessoais/versiculos' },
};

const h2: React.CSSProperties = { fontSize: 19, fontWeight: 700, color: '#111', margin: '28px 0 8px' };
const p: React.CSSProperties = { margin: '0 0 10px', lineHeight: 1.7 };
const ul: React.CSSProperties = { margin: '0 0 10px', paddingLeft: 20, lineHeight: 1.7 };

export default function VersiculosLeoPage() {
  return (
    <div style={{ background: '#fdfdfd', color: '#262626', minHeight: '100vh' }}>
      <header style={{ borderBottom: '1px solid #e5e5e5', background: '#fff' }}>
        <div style={{ maxWidth: 860, margin: '0 auto', padding: '16px 20px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
          <Link href="/financas-pessoais" style={{ color: '#600000', fontWeight: 800, fontSize: 18, textDecoration: 'none' }}>
            Privilege Léo
          </Link>
          <Link href="/financas-pessoais/termos" style={{ color: '#525252', fontSize: 14, textDecoration: 'none' }}>
            Termo de Uso e Privacidade
          </Link>
        </div>
      </header>

      <main style={{ maxWidth: 860, margin: '0 auto', padding: '36px 20px 80px', fontSize: 15 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: '#600000', marginBottom: 8 }}>
          <BookOpen size={22} />
          <span style={{ fontSize: 13, fontWeight: 700 }}>Recurso opcional</span>
        </div>
        <h1 style={{ fontSize: 30, lineHeight: 1.25, fontWeight: 800, margin: '0 0 16px', color: '#111' }}>Versículo do dia e meditação</h1>

        <p style={p}>
          Quem quiser pode receber um versículo bíblico por dia no fim do bom dia do Léo e, se pedir, uma meditação curta sobre ele. É
          para qualquer igreja: usamos só os livros que as Bíblias católica e evangélica têm em comum.
        </p>

        <h2 style={h2}>Só com o seu consentimento</h2>
        <ul style={ul}>
          <li>Preferências religiosas são dados sensíveis pela LGPD (art. 5º, II). Por isso este recurso não faz parte do termo geral: ele só liga se você pedir, com um consentimento separado (art. 11, I).</li>
          <li>O Léo pergunta uma única vez. Para ligar, responda <strong>VERSÍCULO SIM</strong> (ou <strong>QUERO MEDITAÇÃO</strong> para receber também a meditação).</li>
          <li>Para desligar a qualquer momento: <strong>PARAR VERSÍCULOS</strong> ou <strong>PARAR MEDITAÇÃO</strong>.</li>
          <li>Guardamos só se você quer ou não receber, e a data do seu pedido. Nunca perguntamos sua religião ou igreja.</li>
        </ul>

        <h2 style={h2}>De onde vem o texto</h2>
        <p style={p}>
          Os versículos são da <strong>Bíblia Livre</strong>, atualizada a partir da tradução de João Ferreira de Almeida (edição de 1819),
          © 2018 Diego Santos, Mario Sérgio e Marco Teles, sob a licença{' '}
          <a href="http://creativecommons.org/licenses/by/3.0/br/" style={{ color: '#600000' }} rel="noopener noreferrer" target="_blank">
            Creative Commons Atribuição 3.0 Brasil
          </a>
          . Texto obtido no eBible.org. São {VERSICULOS.length} versículos escolhidos sobre esperança, gratidão, trabalho, família e
          prudência com o dinheiro, sempre com o texto original da tradução, sem alterações.
        </p>
        <p style={p}>
          A meditação é escrita com ajuda de inteligência artificial a partir do versículo do dia, com regras para ficar no que é comum a
          todos os cristãos e sem citar outras passagens. Se o texto não passar nessas regras, a meditação daquele dia não é enviada.
        </p>
      </main>
    </div>
  );
}
