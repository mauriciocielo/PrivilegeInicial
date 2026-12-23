import type { Metadata } from 'next';
import Link from 'next/link';
import { ShieldCheck } from 'lucide-react';
import { VERSAO_TERMO_LEO } from '../../../lib/leo-termo-versao';

export const metadata: Metadata = {
  title: 'Termo de Uso e Privacidade — Privilege Léo',
  description:
    'Termo de Uso e Política de Privacidade (LGPD) do Privilege Léo, o assessor financeiro no WhatsApp da Privilege Consultoria.',
  alternates: { canonical: 'https://privilegecontabilidade.cnt.br/financas-pessoais/termos' },
};

const h2: React.CSSProperties = { fontSize: 19, fontWeight: 700, color: '#111', margin: '28px 0 8px' };
const p: React.CSSProperties = { margin: '0 0 10px', lineHeight: 1.7 };
const ul: React.CSSProperties = { margin: '0 0 10px', paddingLeft: 20, lineHeight: 1.7 };

function dataVersao(v: string): string {
  const [a, m, d] = v.split('-');
  return `${d}/${m}/${a}`;
}

export default function TermoPrivilegeLeoPage() {
  return (
    <div style={{ background: '#fdfdfd', color: '#262626', minHeight: '100vh' }}>
      <header style={{ borderBottom: '1px solid #e5e5e5', background: '#fff' }}>
        <div style={{ maxWidth: 'var(--site-shell)', margin: '0 auto', padding: '16px var(--site-gutter)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
          <Link href="/financas-pessoais" style={{ color: '#600000', fontWeight: 800, fontSize: 18, textDecoration: 'none' }}>
            Privilege Léo
          </Link>
          <Link href="/cliente/financas-pessoais" style={{ color: '#525252', fontSize: 14, textDecoration: 'none' }}>
            Ir para o meu painel
          </Link>
        </div>
      </header>

      <main className="public-copy" style={{ maxWidth: 860, margin: '0 auto', padding: '36px var(--site-gutter) 80px', fontSize: 15 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: '#600000', marginBottom: 8 }}>
          <ShieldCheck size={22} />
          <span style={{ fontSize: 13, fontWeight: 700, letterSpacing: '0.06em', textTransform: 'uppercase' }}>LGPD · Lei 13.709/2018</span>
        </div>
        <h1 style={{ fontSize: 30, lineHeight: 1.25, fontWeight: 800, margin: '0 0 6px', color: '#111' }}>
          Termo de Uso e Política de Privacidade do Privilege Léo
        </h1>
        <p style={{ color: '#737373', margin: '0 0 24px' }}>
          Versão {VERSAO_TERMO_LEO} · vigente desde {dataVersao(VERSAO_TERMO_LEO)}
        </p>

        <div style={{ background: '#f8f5f2', border: '1px solid #eadfd6', borderRadius: 14, padding: '16px 18px', marginBottom: 8 }}>
          <strong>Resumo em 30 segundos</strong>
          <ul style={{ ...ul, marginTop: 6, marginBottom: 0 }}>
            <li>O Léo guarda seus gastos, contas, compromissos e documentos para organizar suas finanças pelo WhatsApp e pelo painel.</li>
            <li>Para entender áudios, fotos e mensagens, usamos serviços de inteligência artificial e de voz, alguns com servidores fora do Brasil.</li>
            <li>Seus dados <strong>nunca são vendidos</strong> nem usados para propaganda de terceiros.</li>
            <li>Você pode ver, corrigir, levar ou apagar seus dados quando quiser.</li>
            <li>Sem o seu aceite deste termo, o Léo não trata seus dados.</li>
          </ul>
        </div>

        <h2 style={h2}>1. Quem é o responsável pelos seus dados</h2>
        <p style={p}>
          <strong>PRIVILEGE CONSULTORIA LTDA</strong>, CNPJ 58.033.979/0001-84, Rua Pará, 127, Sala 03, Centro, Francisco Beltrão – PR,
          CEP 85601-290 (“Privilege”), é a controladora dos dados pessoais tratados no Privilege Léo (“Léo”).
        </p>

        <h2 style={h2}>2. O que é o Privilege Léo</h2>
        <p style={p}>
          Um assessor financeiro pessoal que funciona pelo WhatsApp e por um painel web: anota gastos e receitas, organiza contas a pagar,
          cartões e metas, guarda documentos para o Imposto de Renda, lembra compromissos, pesquisa preços e informações na internet e, se
          você tiver empresa cadastrada pela equipe, ajuda a emitir notas fiscais (sempre com a sua confirmação).
        </p>

        <h2 style={h2}>3. Quais dados tratamos</h2>
        <ul style={ul}>
          <li><strong>Cadastro:</strong> nome, e-mail, WhatsApp, cidade e, se você informar, CPF, endereço, profissão e renda.</li>
          <li><strong>Financeiros:</strong> lançamentos, contas e cartões, faturas, boletos e códigos Pix, metas, limites e recibos/notas para o IRPF.</li>
          <li><strong>Conversas:</strong> mensagens de texto, áudios (e sua transcrição), fotos e PDFs que você envia ao Léo.</li>
          <li><strong>Agenda:</strong> compromissos e lembretes, com local e detalhes que você informar; e, se você conectar, o seu Google Agenda.</li>
          <li><strong>Empresa (opcional):</strong> dados da empresa e das notas fiscais, quando o vínculo com o seu CNPJ for feito pela equipe.</li>
          <li><strong>Uso e segurança:</strong> data e hora de acesso, IP e navegador (inclusive no registro do seu aceite deste termo).</li>
        </ul>

        <h2 style={h2}>4. Para que usamos e com qual base legal</h2>
        <ul style={ul}>
          <li><strong>Prestar o serviço que você contratou</strong> (organizar finanças, lembrar, pesquisar, gerar relatórios): execução de contrato (art. 7º, V, da LGPD).</li>
          <li><strong>Usar inteligência artificial e voz</strong> para entender seus áudios, fotos e mensagens e responder em áudio: seu consentimento, dado pelo aceite deste termo (art. 7º, I). Você pode revogá-lo quando quiser.</li>
          <li><strong>Obrigações fiscais e contábeis</strong> (notas fiscais, documentos de IRPF quando você pede revisão ao contador): cumprimento de obrigação legal (art. 7º, II).</li>
          <li><strong>Segurança, prevenção a fraudes e melhoria do serviço:</strong> legítimo interesse (art. 7º, IX), sempre respeitando seus direitos.</li>
        </ul>

        <h2 style={h2}>5. Inteligência artificial</h2>
        <p style={p}>
          O Léo usa inteligência artificial para entender o que você pede, classificar gastos, ler documentos e pesquisar na internet. As
          respostas são sugestões para te ajudar: confira preços, horários e informações antes de comprar ou decidir. O Léo não aprova
          crédito nem toma decisões que afetem seus direitos; se você discordar de uma classificação ou resposta, pode corrigi-la a qualquer
          momento ou pedir revisão por uma pessoa da equipe (art. 20 da LGPD). Notas fiscais só são emitidas depois da sua confirmação.
        </p>

        <h2 style={h2}>6. Com quem compartilhamos</h2>
        <p style={p}>Somente com fornecedores necessários para o serviço funcionar, que tratam os dados em nosso nome e sob contrato:</p>
        <ul style={ul}>
          <li><strong>Meta (WhatsApp):</strong> canal das conversas.</li>
          <li><strong>Groq e Cerebras (EUA):</strong> inteligência artificial, transcrição de áudio, leitura de imagens e pesquisa na internet.</li>
          <li><strong>ElevenLabs (EUA):</strong> geração da voz do Léo nas respostas em áudio.</li>
          <li><strong>Google:</strong> somente se você conectar o seu Google Agenda.</li>
          <li><strong>Provedores de nuvem e banco de dados (Railway e Vercel):</strong> hospedagem do sistema.</li>
          <li><strong>Equipe contábil da Privilege:</strong> quando você pede revisão do IRPF, emissão de DAS ou de nota fiscal.</li>
        </ul>
        <p style={p}>
          Pesquisas na internet são feitas com termos genéricos (produto, cidade, datas), sem seu nome, telefone ou documentos. Não
          vendemos, alugamos nem compartilhamos seus dados para publicidade.
        </p>

        <h2 style={h2}>7. Transferência internacional</h2>
        <p style={p}>
          Alguns desses fornecedores processam dados fora do Brasil (principalmente nos Estados Unidos). Essas transferências são feitas
          para executar o serviço que você contratou e com o seu consentimento, com fornecedores que adotam medidas de segurança e de
          proteção de dados compatíveis com a LGPD (art. 33).
        </p>

        <h2 style={h2}>8. Por quanto tempo guardamos</h2>
        <p style={p}>
          Enquanto sua conta estiver ativa. Se você cancelar ou pedir a exclusão, apagamos ou anonimizamos seus dados, exceto os que a lei
          obriga a guardar (por exemplo, documentos fiscais e de cobrança, pelo prazo legal) e o registro do seu aceite deste termo, que
          serve de comprovação.
        </p>

        <h2 style={h2}>9. Segurança</h2>
        <p style={p}>
          Acesso ao painel com senha ou login Google, conexão criptografada (HTTPS), acesso interno restrito a quem precisa, e travas para
          que os dados de um cliente nunca apareçam para outro.
        </p>

        <h2 style={h2}>10. Seus direitos e como exercê-los</h2>
        <p style={p}>
          Você pode, a qualquer momento: confirmar se tratamos seus dados, acessá-los, corrigi-los, levá-los para outro serviço
          (portabilidade), pedir anonimização ou exclusão, saber com quem foram compartilhados e revogar o consentimento (art. 18).
        </p>
        <ul style={ul}>
          <li><strong>No WhatsApp:</strong> mande “meus dados” ou “privacidade” para o Léo.</li>
          <li><strong>No painel:</strong> aba <em>Perfil</em>.</li>
          <li><strong>Encarregado de dados (DPO):</strong> contato@privilegecontabilidade.cnt.br · (46) 3035-1018.</li>
        </ul>
        <p style={p}>Revogar o consentimento pode impedir o funcionamento do Léo pelo WhatsApp, já que ele depende da leitura das suas mensagens.</p>

        <h2 style={h2}>11. Regras de uso</h2>
        <ul style={ul}>
          <li>O Léo é uma ferramenta de organização e informação; não é consultoria de investimentos nem substitui a análise de um profissional.</li>
          <li>Você é responsável pela veracidade dos dados que informa e por conferir valores antes de pagar boletos ou Pix.</li>
          <li>É proibido usar o serviço para fins ilegais, para enviar dados de terceiros sem autorização ou para tentar acessar dados de outros usuários.</li>
          <li>O serviço é destinado a maiores de 18 anos.</li>
          <li>Planos, valores e período de teste são os informados na contratação; você pode cancelar quando quiser.</li>
        </ul>

        <h2 style={h2}>12. Mudanças neste termo</h2>
        <p style={p}>
          Se este termo mudar, a versão é atualizada e o Léo pede um novo aceite antes de continuar tratando seus dados.
        </p>

        <h2 style={h2}>13. Foro</h2>
        <p style={p}>Fica eleito o foro da comarca de Francisco Beltrão – PR, ressalvados os direitos do consumidor.</p>

        <p style={{ ...p, marginTop: 28, color: '#737373', fontSize: 13.5 }}>
          Veja também a <Link href="/privacidade" style={{ color: '#600000' }}>Política de Privacidade geral da Privilege</Link> e os{' '}
          <Link href="/termos" style={{ color: '#600000' }}>Termos de Uso dos demais serviços</Link>.
        </p>
      </main>
    </div>
  );
}
