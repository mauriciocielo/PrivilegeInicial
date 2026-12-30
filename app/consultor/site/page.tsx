"use client";
import { useEffect, useState } from "react";
import {
  areas,
  categorias,
  diretores,
  paginas,
  telefones,
} from "../../../lib/site/catalogo";
import {
  camposCase,
  tiposProva,
  type Documento,
} from "../../../lib/site/tipos";
import "./painel.css";
type Dados = {
  rascunhos: typeof import("../../../lib/site/rascunhos").rascunhos;
  docs: Documento[];
  leads: { criado: string; dados: Record<string, string> }[];
  stats: { pagina: string; evento: string; total: number }[];
};
const api = "/api/site/admin";
const novo = (kind: Documento["kind"]): Documento => ({
  kind,
  id: "",
  text: "",
  title: "",
  published: false,
});
function opcoes(docs: Documento[], rascunhos: Dados["rascunhos"]) {
  const base: Documento[] = [
    {
      ...novo("canais"),
      id: "canais",
      title: "Telefones e WhatsApp",
      phones: telefones,
      published: true,
    },
    ...paginas.map((p) => ({
      ...novo("pagina"),
      id: p.id,
      title: p.title,
      text: diretores.find((d) => d.id === p.id)?.bio || p.description,
    })),
    ...rascunhos.map((a) => ({
      ...novo("artigo"),
      ...a,
      id: "artigo-" + a.id,
      category: categorias[a.category],
    })),
  ];
  return [
    ...base.map((b) => docs.find((d) => d.id === b.id) || b),
    ...docs.filter((d) => !base.some((b) => b.id === d.id)),
  ];
}
export default function Painel() {
  const [dados, set] = useState<Dados>(),
    [msg, status] = useState("Carregando…"),
    [d, abrir] = useState<Documento>(novo("artigo")),
    [aba, tab] = useState(0),
    [busy, setBusy] = useState(false);
  useEffect(() => {
    fetch(api, { cache: "no-store" })
      .then(async (res) => {
        if (!res.ok) throw Error();
        set(await res.json());
        status("");
      })
      .catch(() =>
        status("Painel indisponível. Verifique o acesso de administrador."),
      );
  }, []);
  if (!dados) return <p role="status">{msg}</p>;
  const { leads, stats, docs } = dados;
  const all = opcoes(docs, dados.rascunhos);
  const patch = (p: Partial<Documento>) => abrir({ ...d, ...p });
  const canais = d.kind === "canais",
    pagina = d.kind === "pagina",
    art = d.kind === "artigo",
    prova = d.kind === "prova";
  async function salvar(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    status("Salvando…");
    try {
      const res = await fetch(api, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(d),
      });
      if (!res.ok) {
        status(
          "Não foi possível salvar. Verifique campos obrigatórios, revisão e permissões.",
        );
        return;
      }
      const saved: Documento = await res.json();
      set(
        (old) =>
          old && {
            ...old,
            docs: [saved, ...old.docs.filter((x) => x.id !== saved.id)],
          },
      );
      abrir(saved);
      status(
        saved.published
          ? "Publicado no site."
          : "Rascunho salvo. Conteúdo fora do ar ou página original restaurada.",
      );
    } catch {
      status("Falha de conexão. Tente novamente.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="pv-admin">
      <h1>Site institucional</h1>
      <div>
        {["Editor", "Contatos", "Desempenho"].map((v, i) => (
          <button key={v} aria-pressed={aba === i} onClick={() => tab(i)}>
            {v}
          </button>
        ))}
      </div>
      {aba === 0 && (
        <>
          <label>
            Editar conteúdo
            <select
              value={d.id && all.some((a) => a.id === d.id) ? d.id : ""}
              onChange={(e) => {
                abrir(
                  all.find((a) => a.id === e.target.value) || novo("artigo"),
                );
                status("");
              }}
            >
              <option value="">Selecione uma página ou publicação</option>
              {all.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.kind} · {a.title} {a.published ? "✓" : ""}
                </option>
              ))}
            </select>
          </label>
          {(["artigo", "case", "prova"] as const).map((k, i) => (
            <button
              key={k}
              onClick={() => {
                abrir(novo(k));
                status("");
              }}
            >
              {["Novo artigo", "Novo case", "Nova prova social"][i]}
            </button>
          ))}
          <form key={d.kind} onSubmit={salvar}>
            <h2>
              {canais
                ? "Canais por equipe"
                : pagina
                  ? "Página"
                  : art
                    ? "Artigo"
                    : prova
                      ? "Prova social"
                      : "Case"}
            </h2>
            {canais ? (
              areas.map((a) => (
                <label key={a}>
                  {a} · DDI, DDD e número
                  <input
                    required
                    value={d.phones?.[a] || ""}
                    onChange={(e) =>
                      patch({ phones: { ...d.phones, [a]: e.target.value } })
                    }
                  />
                </label>
              ))
            ) : (
              <>
                {!pagina && (
                  <label>
                    Identificador único {art ? "em /conteudos/" : ""}
                    <input
                      required
                      maxLength={100}
                      pattern="[a-z0-9]+(-[a-z0-9]+)*"
                      placeholder="exemplo-de-endereco"
                      disabled={all.some((a) => a.id === d.id) && !!d.updated}
                      value={d.id.slice(d.kind.length + 1)}
                      onChange={(e) =>
                        patch({ id: d.kind + "-" + e.target.value })
                      }
                    />
                  </label>
                )}
                <label>
                  Título
                  <input
                    required
                    maxLength={160}
                    value={d.title}
                    onChange={(e) => patch({ title: e.target.value })}
                  />
                </label>
                {(art || prova) && (
                  <>
                    <label>
                      Categoria
                      <select
                        required={d.published}
                        value={d.category || ""}
                        onChange={(e) =>
                          patch({ category: e.target.value || undefined })
                        }
                      >
                        <option value="">Escolha</option>
                        {(art ? categorias : tiposProva).map((c) => (
                          <option key={c}>{c}</option>
                        ))}
                      </select>
                    </label>
                    <label>
                      {art
                        ? "Autor responsável"
                        : "Diretor relacionado (opcional)"}
                      <select
                        required={art && d.published}
                        value={d.author || ""}
                        onChange={(e) =>
                          patch({ author: e.target.value || undefined })
                        }
                      >
                        <option value="">Escolha</option>
                        {diretores.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.nome}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      Referência pública HTTPS
                      <input
                        type="url"
                        value={d.link || ""}
                        onChange={(e) => patch({ link: e.target.value })}
                      />
                    </label>
                  </>
                )}
                {d.kind === "case" ? (
                  camposCase.map((c, i) => (
                    <label key={c}>
                      {c}
                      <textarea
                        required={i < 7 && d.published}
                        value={d.fields?.[i] || ""}
                        onChange={(e) =>
                          patch({
                            fields: camposCase.map((_, j) =>
                              i === j ? e.target.value : d.fields?.[j] || "",
                            ),
                          })
                        }
                      />
                    </label>
                  ))
                ) : (
                  <label>
                    {pagina ? "Apresentação da página ou biografia" : "Texto"}
                    <textarea
                      rows={9}
                      required={pagina || d.published}
                      value={d.text}
                      onChange={(e) => patch({ text: e.target.value })}
                    />
                  </label>
                )}
                {(art || pagina) && (
                  <>
                    <label>
                      Título SEO
                      <input
                        maxLength={100}
                        value={d.seo || ""}
                        onChange={(e) => patch({ seo: e.target.value })}
                      />
                    </label>
                    <label>
                      Descrição SEO
                      <textarea
                        maxLength={320}
                        value={d.desc || ""}
                        onChange={(e) => patch({ desc: e.target.value })}
                      />
                    </label>
                  </>
                )}
                {!pagina && (
                  <>
                    <label>
                      Registro interno da revisão ou autorização
                      <input
                        required={d.published}
                        value={d.proof || ""}
                        onChange={(e) => patch({ proof: e.target.value })}
                      />
                    </label>
                    <label>
                      <input
                        type="checkbox"
                        required={d.published}
                        checked={!!d.consent}
                        onChange={(e) => patch({ consent: e.target.checked })}
                      />{" "}
                      Confirmei autoria, revisão, autorização e remoção de dados
                      confidenciais.
                    </label>
                  </>
                )}
                <label>
                  <input
                    type="checkbox"
                    checked={d.published}
                    onChange={(e) => patch({ published: e.target.checked })}
                  />{" "}
                  Publicar no site ao salvar. Desmarcar retira a publicação ou
                  restaura a página original.
                </label>
              </>
            )}
            <button
              disabled={busy || (!d.updated && docs.some((x) => x.id === d.id))}
            >
              Salvar
            </button>
            <p role="status">{msg}</p>
          </form>
        </>
      )}
      {aba === 1 && (
        <>
          <h2>Últimos 500 contatos</h2>
          {leads.map(({ criado, dados: l }, i) => (
            <details key={i}>
              <summary>
                {new Date(criado).toLocaleString("pt-BR")} · {l.empresa} ·{" "}
                {l.area} · {l.origem}
              </summary>
              {Object.entries(l).map(
                ([k, v]) =>
                  v && (
                    <p key={k}>
                      <b>{k}</b> · {v}
                    </p>
                  ),
              )}
            </details>
          ))}
        </>
      )}
      {aba === 2 && (
        <>
          <h2>Últimos 30 dias</h2>
          <p>
            Visitas e cliques com consentimento. Agendamento e WhatsApp medem
            cliques. Pedidos confirmados aparecem na aba Contatos.
          </p>
          <table>
            <thead>
              <tr>
                <th>Página</th>
                <th>Evento</th>
                <th>Total</th>
              </tr>
            </thead>
            <tbody>
              {stats.map((s) => (
                <tr key={s.pagina + s.evento}>
                  <td>{s.pagina}</td>
                  <td>{s.evento}</td>
                  <td>{s.total}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </main>
  );
}
