import Inicio from "./Inicio";
import { paginas, diretores } from "../lib/site/catalogo";
import { publico } from "../lib/site/db";
import { faqs } from "./pageData";
import { Seo } from "../components/site/Seo";
import { Formulario } from "../components/site/Interacoes";
import { meta } from "../components/site/Site";
import "../components/site/site.css";
export const dynamic = "force-dynamic";
export function generateMetadata() {
  return meta("inicio");
}
export default async function Home() {
  const { docs, phones } = await publico();
  const edit = docs.find((d) => d.id === "inicio");
  const title = edit?.title || paginas[0].title,
    description = edit?.text || paginas[0].description;
  const bios = diretores.map(
    (d) => docs.find((p) => p.id === d.id)?.text || d.bio,
  );
  return (
    <>
      <Seo
        id="inicio"
        title={title}
        description={description}
        phones={phones}
        owners={[]}
        faq={faqs}
      />
      <Inicio {...{ title, description, phones, bios }}>
        <div className="pv pv-inicio">
          <nav className="faixa" aria-label="Mais conteúdos do site">
            <a href="/solucoes-por-segmento">Soluções por segmento</a>
            <a href="/cases-de-sucesso">Cases de sucesso</a>
            <a href="/conteudos">Conteúdos</a>
            <a href="/ferramentas">Ferramentas financeiras</a>
          </nav>
          {docs
            .filter((d) => d.kind === "prova")
            .map((d) => (
              <section key={d.id}>
                <small>{d.category}</small>
                <h2>{d.title}</h2>
                <p>{d.text}</p>
                {d.link && <a href={d.link}>Fonte ↗</a>}
              </section>
            ))}
          <Formulario area="Consultoria" />
        </div>
      </Inicio>
    </>
  );
}
