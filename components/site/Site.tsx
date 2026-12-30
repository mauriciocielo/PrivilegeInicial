import Link from "next/link";
import Image from "next/image";
import { ArrowLeft } from "lucide-react";
import WhatsAppIcon from "../WhatsAppIcon";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import {
  areas,
  categorias,
  cidades,
  diretores,
  hubs,
  mapa,
  paginas,
  servicos,
  type Area,
} from "../../lib/site/catalogo";
import { publico } from "../../lib/site/db";
import { camposCase, linkWa, type Documento } from "../../lib/site/tipos";
import {
  faqs,
  consultoriaServices,
  contabilidadeServices,
  metodologiaPassos,
} from "../../app/pageData";
import { Seo, url } from "./Seo";
import { Externo, Formulario, Privacidade } from "./Interacoes";
import Simulador from "./Simulador";
import "./site.css";
const page = (id: string) => paginas.find((p) => p.id === id);
function resolve(id: string, docs: Documento[]) {
  const p = page(id);
  const article = docs.find(
    (d) => d.kind === "artigo" && "conteudos/" + d.id.slice(7) === id,
  );
  const edit = article || docs.find((d) => d.kind === "pagina" && d.id === id);
  if (!p && !article) notFound();
  const title = edit?.title || p!.title;
  return {
    article,
    edit,
    title,
    description:
      edit?.desc || article?.text.slice(0, 158) || p?.description || title,
  };
}
export async function meta(id: string): Promise<Metadata> {
  const { title, article, edit, description } = resolve(
    id,
    (await publico()).docs,
  );
  const name = edit?.seo || title;
  return {
    title: name,
    description,
    alternates: { canonical: url(id) },
    openGraph: {
      title: name,
      description,
      url: url(id),
      locale: "pt_BR",
      siteName: "Privilege",
      type: article ? "article" : "website",
      images: ["/og-image.png"],
    },
    twitter: {
      card: "summary_large_image",
      title: name,
      description,
      images: ["/og-image.png"],
    },
  };
}
const agenda = (
  <a className="agenda" href="/agendar">
    Agendar uma reunião <span aria-hidden>↗</span>
  </a>
);
function Foto({ i }: { i: number }) {
  const d = diretores[i];
  return (
    <img
      className={"retrato " + d.foto}
      src={"/site/" + d.foto + ".webp"}
      width="600"
      height={i ? 900 : 1066}
      alt={d.nome}
      loading="lazy"
    />
  );
}
function Diretoria() {
  return (
    <section id="quem-somos">
      <small>Diretoria</small>
      <h2>Conheça quem está à frente da Privilege</h2>
      <div className="dupla">
        {diretores.map((d, i) => (
          <a key={d.id} href={"/" + d.id} className="diretor">
            <Foto i={i} />
            <div>
              <strong>{d.nome}</strong>
              <p>{d.cargo}</p>Conheça o perfil →
            </div>
          </a>
        ))}
      </div>
    </section>
  );
}
function lista(area: string) {
  return (
    <section>
      <h2>
        {area === "Segmentos"
          ? "Soluções por segmento"
          : "Serviços de " + area.toLowerCase()}
      </h2>
      <div className="dupla lista">
        {servicos
          .filter((s) => s.area === area)
          .map((s) => (
            <a key={s.id} href={"/" + s.id}>
              {s.title} <span aria-hidden>↗</span>
            </a>
          ))}
      </div>
    </section>
  );
}
function Artigos({ docs, author }: { docs: Documento[]; author?: string }) {
  const items = docs.filter(
    (d) => d.kind === "artigo" && (!author || d.author === author),
  );
  if (author && !items.length) return null;
  return (
    <section>
      <h2>Artigos publicados</h2>
      {!items.length && (
        <p>
          Os primeiros textos estão em revisão. Enquanto isso, acesse as{" "}
          <a href="/ferramentas">ferramentas financeiras</a>.
        </p>
      )}
      {categorias.map((c) => {
        const posts = items.filter((d) => d.category === c);
        return posts.length ? (
          <div key={c}>
            <h3>{c}</h3>
            {posts.map((d) => (
              <p key={d.id}>
                <a href={"/conteudos/" + d.id.slice(7)}>{d.title}</a> ·{" "}
                {diretores.find((p) => p.id === d.author)?.nome} ·{" "}
                {data(d.date)}
              </p>
            ))}
          </div>
        ) : null;
      })}
    </section>
  );
}
function data(date?: string) {
  return (
    date &&
    new Date(date).toLocaleDateString("pt-BR", {
      timeZone: "America/Sao_Paulo",
    })
  );
}
function Cases({ docs }: { docs: Documento[] }) {
  const items = docs.filter((d) => d.kind === "case");
  return (
    <section id="resultados">
      <h2>Como avaliamos resultados</h2>
      <p>
        Partimos de uma pergunta do empresário, identificamos o período de
        comparação e escolhemos um indicador. Na gestão de caixa, por exemplo,
        comparamos o prazo de recebimento com o de pagamento para localizar
        semanas de maior pressão financeira.
      </p>
      {items.map((d) => (
        <article key={d.id}>
          <h3>{d.title}</h3>
          {d.fields?.map(
            (v, i) =>
              v && (
                <p key={i}>
                  <b>{camposCase[i].replace(" (opcional)", "")}</b> · {v}
                </p>
              ),
          )}
        </article>
      ))}
      {!items.length && (
        <p>
          Publicamos apenas projetos com divulgação autorizada.{" "}
          <a href="/agendar">Converse sobre a sua empresa →</a>
        </p>
      )}
    </section>
  );
}
function Endereco() {
  return (
    <section id="contato">
      <div className="dupla">
        <div>
          <small>Francisco Beltrão · PR</small>
          <h2>Visite a Privilege</h2>
          <p>
            Rua Pará, 127, Sala 03, Centro
            <br />
            Francisco Beltrão – PR, 85601-290
            <br />
            Segunda a sexta, das 8h às 18h
          </p>
          <a href={mapa}>Como chegar ↗</a>
        </div>
        <img
          loading="lazy"
          width="1000"
          height="563"
          className="sede"
          src="/site/sede.webp"
          alt="Sede da Privilege em Francisco Beltrão"
        />
      </div>
      <h3>Onde atendemos</h3>
      <p>{cidades.join(" · ")}</p>
      <Externo map />
    </section>
  );
}
export async function renderSite(id: string) {
  const { docs, phones } = await publico();
  const { title, edit, article, description } = resolve(id, docs);
  if (id === "inicio") notFound();
  const about = id === "sobre-a-privilege";
  const s = servicos.find((p) => p.id === id),
    hub = hubs.indexOf(id),
    dir = diretores.findIndex((d) => d.id === id);
  const segment = s?.area === "Segmentos";
  const accounting =
    s?.area === "Contabilidade" ||
    id.startsWith("contabilidade-") ||
    hub === 0 ||
    dir === 0;
  const owners =
    segment && !id.includes("farmacias")
      ? [0, 1]
      : s || hub >= 0
        ? [accounting ? 0 : 1]
        : [];
  const area: Area = accounting ? "Contabilidade" : "Consultoria";
  const wa = (a: Area) => linkWa(phones[a], a);
  const faq = s
    ? [{ q: s.q, a: s.a }]
    : hub === 0
      ? faqs.slice(1)
      : hub === 1
        ? [faqs[3]]
        : [];
  const parent = page(
    article
      ? "conteudos"
      : segment
        ? "solucoes-por-segmento"
        : s
          ? hubs[+!accounting]
          : dir >= 0
            ? "sobre-a-privilege"
            : "",
  );
  const bio = (i: number) =>
    docs.find((d) => d.kind === "pagina" && d.id === diretores[i].id)?.text ||
    diretores[i].bio;
  return (
    <>
      <div id="inicio">
        <Seo
          {...{ id, title, description, phones, article, owners, faq, parent }}
        />
      </div>
      <header
        style={{
          borderBottom: "1px solid #e5e5e5",
          background: "#fff",
          position: "sticky",
          top: 0,
          zIndex: 50,
        }}
      >
        <div
          style={{
            maxWidth: "var(--site-shell)",
            margin: "0 auto",
            padding: "18px var(--site-gutter)",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: "16px",
            flexWrap: "wrap",
          }}
        >
          <Link
            href="/"
            style={{ display: "inline-flex", alignItems: "center" }}
          >
            <Image
              src="/privilege-logo-colorida.svg"
              alt="Privilege Contabilidade e Consultoria"
              width={170}
              height={42}
              priority
            />
          </Link>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: "12px",
              flexWrap: "wrap",
            }}
          >
            <Link
              href="/"
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "8px",
                color: "#525252",
                textDecoration: "none",
                fontSize: "15.5px",
                fontWeight: 500,
                padding: "8px 14px",
                borderRadius: "8px",
                border: "1px solid #e5e5e5",
              }}
            >
              <ArrowLeft size={16} /> Voltar ao Início
            </Link>
            <a
              href={wa(area)}
              target="_blank"
              rel="noopener noreferrer"
              style={{
                background: "#600000",
                color: "#fff",
                padding: "8px 18px",
                borderRadius: "8px",
                textDecoration: "none",
                fontWeight: 600,
                fontSize: "15.5px",
                display: "inline-flex",
                alignItems: "center",
                gap: "8px",
              }}
            >
              <WhatsAppIcon size={16} color="#ffffff" /> Falar no WhatsApp
            </a>
          </div>
        </div>
      </header>
      <main className="pv privilege-article" id="principal">
        <div className="mast">
          <div className="wrap topo">
            <div className="trilha">
              <a href="/">Início</a>
              {parent && (
                <>
                  {" "}
                  / <a href={"/" + parent.id}>{parent.title}</a>
                </>
              )}{" "}
              / {title}
            </div>
            <h1>{title}</h1>
            {article ? (
              <p>
                {article.category} · Por{" "}
                <a href={"/" + article.author}>
                  {diretores.find((d) => d.id === article.author)?.nome}
                </a>
                <br />
                Publicado em {data(article.date)} · Atualizado em{" "}
                {data(article.updated)}
              </p>
            ) : (
              <p>
                {dir >= 0
                  ? diretores[dir].cargo + " · CRC-PR " + diretores[dir].crc
                  : edit?.text || page(id)?.description}
              </p>
            )}
            {(owners.length > 0 || dir >= 0) && (
              <>
                <div className="acoes">
                  <a className="acao" href={wa(area)}>
                    {"Falar com a equipe de " + area}
                  </a>
                  {agenda}
                </div>
                {owners.length > 0 && (
                  <p>
                    Diretoria ·{" "}
                    {owners.map((i) => (
                      <a key={i} href={"/" + diretores[i].id}>
                        {diretores[i].nome}{" "}
                      </a>
                    ))}
                  </p>
                )}
              </>
            )}
          </div>
        </div>
        <div className="wrap">
          {id === "ferramentas" && (
            <>
              <Simulador />
              <Formulario area={area} />
            </>
          )}
          {article && (
            <article className="texto">
              {article.text.split(/\n+/).map((p, i) => (
                <p key={i}>{p}</p>
              ))}
              {article.link && (
                <a href={article.link}>Consultar referência ↗</a>
              )}
            </article>
          )}
          {dir >= 0 && (
            <>
              <section className="dupla perfil">
                <Foto i={dir} />
                <div>
                  <h2>Trajetória profissional</h2>
                  <p>{bio(dir)}</p>
                  <a href={"https://instagram.com/" + diretores[dir].social}>
                    Instagram ↗
                  </a>
                  <p>
                    <a href={"/" + hubs[dir]}>
                      Especialidades de {areas[dir]} →
                    </a>
                  </p>
                </div>
              </section>
              <Artigos docs={docs} author={id} />
            </>
          )}
          {about && <Diretoria />}
          {(hub === 0 || hub === 1) && (
            <>
              {lista(areas[hub])}
              <section>
                <h2>Rotinas e entregas</h2>
                {(hub ? consultoriaServices : contabilidadeServices).map(
                  (d) => (
                    <details key={d.title}>
                      <summary>{d.title}</summary>
                      <p>{d.desc}</p>
                      <p>{d.items.join(" · ")}</p>
                    </details>
                  ),
                )}
              </section>
            </>
          )}
          {id === "solucoes-por-segmento" && lista("Segmentos")}
          {!!faq.length && (
            <section id="faq">
              <h2>{s ? "Na prática" : "Dúvidas frequentes"}</h2>
              {faq.map((f) => (
                <div key={f.q}>
                  <h3>{f.q}</h3>
                  <p>{f.a}</p>
                </div>
              ))}
            </section>
          )}
          {s && (
            <section>
              <h2>Como começar</h2>
              <p>
                {segment
                  ? "O time contábil confere a documentação fiscal e os registros da atividade. A consultoria usa os dados conciliados para discutir custos, prazos e margem com a gestão."
                  : accounting
                    ? "Na reunião inicial, explique sua atividade e o regime atual, se já tiver empresa. A equipe define os documentos necessários e combina o calendário de entrega."
                    : "Escolha o período que deseja analisar e a decisão que precisa tomar. A equipe avalia as fontes de dados, seleciona indicadores e combina como acompanhar as mudanças."}
              </p>
              <div className="acoes">
                <a href={"/" + hubs[0]}>Contabilidade →</a>
                <a href={"/" + hubs[1]}>Consultoria →</a>
                <a href="/ferramentas">Ferramentas →</a>
              </div>
            </section>
          )}
          {(about || hub === 1) && (
            <section>
              <h2>Como trabalhamos</h2>
              {metodologiaPassos.map((d) => (
                <p key={d.step}>
                  <strong>
                    {d.step} · {d.title}
                  </strong>{" "}
                  — {d.desc}
                </p>
              ))}
            </section>
          )}
          {id === "conteudos" && <Artigos docs={docs} />}
          {id === "cases-de-sucesso" && <Cases docs={docs} />}
          {docs
            .filter(
              (d) =>
                d.kind === "prova" && (about || (dir >= 0 && d.author === id)),
            )
            .map((d) => (
              <section key={d.id}>
                <small>{d.category}</small>
                <h2>{d.title}</h2>
                <p>{d.text}</p>
                {d.link && <a href={d.link}>Fonte ↗</a>}
              </section>
            ))}
          {id !== "ferramentas" && <Formulario area={area} />}
          {about && <Endereco />}
        </div>
      </main>
      <footer
        style={{
          borderTop: "1px solid #e5e5e5",
          background: "#111",
          color: "#a3a3a3",
          padding: "36px var(--site-gutter)",
          fontSize: "14.5px",
        }}
      >
        <div
          style={{
            maxWidth: "var(--site-content)",
            margin: "0 auto",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            flexWrap: "wrap",
            gap: "16px",
          }}
        >
          <div>
            <strong style={{ color: "#fff" }}>
              Privilege Contabilidade e Consultoria
            </strong>{" "}
            · Privilege Consultoria Ltda (CNPJ 58.033.979/0001-84)
            <br />
            Rua Pará, 127, Sala 03 – Centro, Francisco Beltrão – PR, CEP
            85601-290 · Telefone:{" "}
            <a
              href="tel:+554630351018"
              style={{ color: "#fff", textDecoration: "none" }}
            >
              (46) 3035-1018
            </a>{" "}
            · E-mail:{" "}
            <a
              href="mailto:contato@privilegecontabilidade.cnt.br"
              style={{ color: "#a3a3a3", textDecoration: "none" }}
            >
              contato@privilegecontabilidade.cnt.br
            </a>
          </div>
          <div style={{ display: "flex", gap: "16px", flexWrap: "wrap" }}>
            <Link href="/" style={{ color: "#fff", textDecoration: "none" }}>
              Início
            </Link>
            <Link
              href="/planejamento-tributario"
              style={{ color: "#fff", textDecoration: "none" }}
            >
              Planejamento Tributário
            </Link>
            <Link
              href="/abertura-de-empresa-francisco-beltrao"
              style={{ color: "#fff", textDecoration: "none" }}
            >
              Abertura de Empresa
            </Link>
            <Link
              href="/contabilidade-agronegocio"
              style={{ color: "#fff", textDecoration: "none" }}
            >
              Agronegócio
            </Link>
            <Link
              href="/contato"
              style={{ color: "#fff", textDecoration: "none" }}
            >
              Contato
            </Link>
            <Link
              href="/privacidade"
              style={{ color: "#fff", textDecoration: "none" }}
            >
              Privacidade
            </Link>
          </div>
        </div>
        <div className="pv pv-preferencias">
          <Privacidade />
        </div>
      </footer>
    </>
  );
}
