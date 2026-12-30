import { base, diretores, cidades, areas, mapa } from "../../lib/site/catalogo";
import { publico } from "../../lib/site/db";
import type { Documento } from "../../lib/site/tipos";
export const url = (id: string) => base + "/" + (id === "inicio" ? "" : id);
export function Seo({
  id,
  title,
  description,
  phones,
  article,
  owners,
  faq,
  parent,
}: {
  id: string;
  title: string;
  description: string;
  phones: Awaited<ReturnType<typeof publico>>["phones"];
  article?: Documento;
  owners: number[];
  faq: { q: string; a: string }[];
  parent?: { id: string; title: string };
}) {
  const canonical = url(id);
  const ref = (id: string) => ({ "@id": id });
  const org = ref(base + "/#empresa"),
    web = ref(base + "/#site"),
    page = ref(canonical + "#pagina");
  const people = diretores.map((d) => ({
    ...ref(url(d.id) + "#pessoa"),
    "@type": "Person",
    name: d.nome,
    jobTitle: d.cargo,
    url: url(d.id),
    image: base + "/site/" + d.foto + ".webp",
    worksFor: org,
    sameAs: ["https://instagram.com/" + d.social],
  }));
  const graph: unknown[] = [
    {
      ...org,
      "@type": ["Organization", "LocalBusiness", "AccountingService"],
      name: "Privilege Contabilidade e Consultoria",
      url: base,
      logo: base + "/privilege-logo-colorida.svg",
      image: base + "/site/sede.webp",
      hasMap: mapa,
      telephone: "+554630351018",
      email: "contato@privilegecontabilidade.cnt.br",
      address: {
        "@type": "PostalAddress",
        streetAddress: "Rua Pará, 127, Sala 03, Centro",
        addressLocality: "Francisco Beltrão",
        addressRegion: "PR",
        postalCode: "85601-290",
        addressCountry: "BR",
      },
      areaServed: cidades,
      employee: people.map((p) => ref(p["@id"])),
      contactPoint: areas.map((a) => ({
        "@type": "ContactPoint",
        contactType: a,
        telephone: "+" + phones[a],
      })),
      sameAs: [
        "https://instagram.com/privilegefb",
        "https://www.linkedin.com/company/privilege-assessoria-cont%C3%A1bil/",
      ],
    },
    ...people,
    {
      ...web,
      "@type": "WebSite",
      url: base,
      name: "Privilege",
      publisher: org,
    },
    {
      ...page,
      "@type": "WebPage",
      name: title,
      description,
      url: canonical,
      isPartOf: web,
      about: people.find((p) => p.url === canonical)
        ? ref(canonical + "#pessoa")
        : org,
    },
    {
      "@type": "BreadcrumbList",
      itemListElement: [
        { id: "inicio", title: "Início" },
        ...(parent ? [parent] : []),
        ...(id === "inicio" ? [] : [{ id, title }]),
      ].map((p, i) => ({
        "@type": "ListItem",
        position: i + 1,
        name: p.title,
        item: url(p.id),
      })),
    },
  ];
  if (faq.length)
    graph.push({
      "@type": "FAQPage",
      "@id": canonical + "#faq",
      isPartOf: page,
      mainEntity: faq.map((f) => ({
        "@type": "Question",
        name: f.q,
        acceptedAnswer: { "@type": "Answer", text: f.a },
      })),
    });
  if (owners.length)
    graph.push({
      "@type": "Service",
      name: title,
      description,
      provider: org,
      areaServed: cidades,
      mainEntityOfPage: page,
      subjectOf: owners.map((i) => ref(people[i].url + "#pagina")),
    });
  if (article)
    graph.push({
      "@type": ["Article", "BlogPosting"],
      headline: title,
      description,
      mainEntityOfPage: page,
      author: ref(url(article.author!) + "#pessoa"),
      publisher: org,
      datePublished: article.date,
      dateModified: article.updated,
      image: base + "/site/sede.webp",
    });
  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{
        __html: JSON.stringify({
          "@context": "https://schema.org",
          "@graph": graph,
        }).replace(/</g, "\\u003c"),
      }}
    />
  );
}
