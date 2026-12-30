export type Documento = {
  id: string;
  kind: "pagina" | "artigo" | "case" | "prova" | "canais";
  title: string;
  text: string;
  seo?: string;
  desc?: string;
  author?: string;
  category?: string;
  published: boolean;
  date?: string;
  updated?: string;
  proof?: string;
  fields?: string[];
  phones?: Record<string, string>;
  link?: string;
  consent?: boolean;
};
export const camposCase = [
  "Segmento",
  "Problema",
  "Diagnóstico",
  "Estratégia",
  "Solução",
  "Período",
  "Resultados mensuráveis",
  "Depoimento autorizado (opcional)",
];
export const tiposProva = [
  "Avaliações do Google",
  "Depoimentos",
  "Empresas atendidas",
  "Entrevistas",
  "Palestras e eventos",
  "Certificações",
  "Parceiros estratégicos",
  "Resultados comprovados",
];
export const slugValido = (v: string) =>
  /^[a-z0-9]+(-[a-z0-9]+)*$/.test(v) && v.length <= 110;
export const numero = (v: string) =>
  v.replace(/[^0-9]/g, "").replace(/^(?=\d{10,11}$)/, "55");
export const linkWa = (tel: string, area: string) =>
  "https://wa.me/" +
  numero(tel) +
  "?text=" +
  encodeURIComponent(
    "Olá, gostaria de falar com a equipe de " + area + " da Privilege.",
  );
export function origem(source: string, ref: string) {
  const s = source.toLowerCase().trim() || ref.toLowerCase();
  const fontes = [
    ["ChatGPT", "chatgpt|openai"],
    ["Gemini", "gemini"],
    ["Perplexity", "perplexity"],
    ["Claude", "claude"],
    ["Copilot", "copilot"],
    ["Google", "google"],
    ["Instagram", "instagram|ig"],
    ["Facebook", "facebook|fb"],
    ["LinkedIn", "linkedin"],
    ["Indicação", "indica[cç][aã]o|referral"],
    ["Bing", "bing"],
    ["Direto", "direto|direct"],
  ];
  return (
    fontes.find(([, pattern]) =>
      new RegExp("(^|[. /_-])(" + pattern + ")([. /_-]|$)").test(s),
    )?.[0] || (s ? "Outra origem" : "Direto ou desconhecido")
  );
}
