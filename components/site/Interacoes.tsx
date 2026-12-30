"use client";
import { useEffect, useState } from "react";
import { areas, type Area } from "../../lib/site/catalogo";
import StoreLocator from "../StoreLocator";
type Tracking = Window & {
  dataLayer?: unknown[];
  gtag?: (...a: unknown[]) => void;
};
function registrar(event: string) {
  if (localStorage.getItem("pv-consent") !== "sim") return;
  const w = window as Tracking;
  if (event !== "page_view") {
    if (process.env.NEXT_PUBLIC_GTM_ID) w.dataLayer?.push({ event });
    else w.gtag?.("event", event);
  }
  if (event === "diagnostico") return;
  fetch("/api/site", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    keepalive: true,
    body: JSON.stringify({ event, page: location.pathname }),
  }).catch(() => {});
}
function fonte(): Record<string, string> {
  const params = new URLSearchParams(location.search);
  const ref = document.referrer ? new URL(document.referrer).hostname : "";
  if (ref === location.hostname && !params.has("utm_source")) return {};
  return {
    ref,
    ...Object.fromEntries(
      ["utm_source", "utm_medium", "utm_campaign"].map((k) => [
        k,
        (params.get(k) || "").slice(0, 120),
      ]),
    ),
  };
}
export function Privacidade() {
  const [mostrar, set] = useState(false);
  const [aceite, ativar] = useState(false);
  useEffect(() => {
    const op = localStorage.getItem("pv-consent");
    set(!op);
    ativar(op === "sim");
  }, []);
  useEffect(() => {
    if (!aceite) return;
    const f = fonte();
    if (f.ref !== undefined)
      sessionStorage.setItem("pv-ref", JSON.stringify(f));
    const w = window as Tracking;
    const layer = (w.dataLayer ??= []);
    const gtm = process.env.NEXT_PUBLIC_GTM_ID;
    const ga = process.env.NEXT_PUBLIC_GA_ID || "G-KXZ9EZV079";
    if (!document.getElementById("pv-analytics")) {
      const script = document.createElement("script");
      script.id = "pv-analytics";
      if (gtm) {
        layer.push({ "gtm.start": Date.now(), event: "gtm.js" });
      } else {
        w.gtag = function () {
          layer.push(arguments);
        };
        w.gtag("js", new Date());
        w.gtag("config", ga, {
          page_location: location.origin + location.pathname,
        });
      }
      script.src =
        "https://www.googletagmanager.com/" +
        (gtm
          ? "gtm.js?id=" + encodeURIComponent(gtm)
          : "gtag/js?id=" + encodeURIComponent(ga));
      document.head.appendChild(script);
    }
    registrar("page_view");
    function click(e: MouseEvent) {
      const a = (e.target as Element)?.closest("a");
      if (!a) return;
      if (a.hostname === "wa.me") registrar("whatsapp_click");
      else if (a.protocol === "tel:") registrar("phone_click");
      else if (a.pathname === "/agendar") registrar("agendamento");
    }
    document.addEventListener("click", click);
    return () => document.removeEventListener("click", click);
  }, [aceite]);
  function escolha(sim: boolean) {
    localStorage.setItem("pv-consent", sim ? "sim" : "nao");
    set(false);
    if (!sim) {
      sessionStorage.removeItem("pv-ref");
      if (aceite) location.reload();
    }
    ativar(sim);
  }
  return (
    <>
      <button onClick={() => set(true)}>Preferências de cookies</button>
      {mostrar && (
        <aside aria-label="Cookies" className="cookies">
          <span>
            Podemos usar cookies para medir visitas e contatos?{" "}
            <a href="/privacidade">Privacidade</a>
          </span>
          <button onClick={() => escolha(false)}>Recusar</button>
          <button onClick={() => escolha(true)}>Aceitar</button>
        </aside>
      )}
    </>
  );
}
export function Externo({ map = false }) {
  const [aberto, set] = useState(false);
  return aberto ? (
    <div style={{ height: map ? 360 : 130 }}>
      {map ? (
        <StoreLocator />
      ) : (
        <iframe
          title="Impostômetro Nacional"
          src="https://impostometro.com.br/widget/contador/"
          width="100%"
          height="120"
        />
      )}
    </div>
  ) : (
    <button onClick={() => set(true)}>
      {map ? "Carregar mapa do Google" : "Exibir Impostômetro Nacional"}
    </button>
  );
}
export function Formulario({ area }: { area: Area }) {
  const [msg, set] = useState(""),
    [link, ok] = useState("");
  async function enviar(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const campos = Object.fromEntries(new FormData(e.currentTarget));
    set("Registrando…");
    try {
      const source =
        localStorage.getItem("pv-consent") === "sim"
          ? JSON.parse(sessionStorage.getItem("pv-ref") || "{}")
          : {};
      const res = await fetch("/api/site", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...source, ...campos, page: location.pathname }),
      });
      if (!res.ok) {
        set(
          res.status === 422
            ? "Confira os campos e o WhatsApp com DDD."
            : res.status === 429
              ? "Aguarde um minuto antes de tentar novamente."
              : "Não foi possível registrar. Tente novamente ou use um dos canais diretos.",
        );
        return;
      }
      ok((await res.json()).url);
      set(
        "Solicitação registrada. Você também pode iniciar uma conversa com a equipe escolhida.",
      );
      registrar("diagnostico");
    } catch {
      set("Falha na conexão. Confira sua internet e tente novamente.");
    }
  }
  return (
    <section id="diagnostico">
      <h2>Solicite um diagnóstico empresarial</h2>
      {!link && (
        <form className="dupla" onSubmit={enviar}>
          {[
            "Nome",
            "Empresa",
            "Cidade",
            "WhatsApp com DDD",
            "E-mail",
            "Segmento de atuação",
            "Faixa de faturamento (opcional)",
            "Quantidade de colaboradores (opcional)",
          ].map((l, i) => (
            <label key={l}>
              {l}
              <input
                name={
                  [
                    "nome",
                    "empresa",
                    "cidade",
                    "whatsapp",
                    "email",
                    "segmento",
                    "faturamento",
                    "colaboradores",
                  ][i]
                }
                maxLength={i === 7 ? 8 : i === 6 ? 60 : 160}
                type={i === 4 ? "email" : i === 3 ? "tel" : "text"}
                pattern={i === 7 ? "[0-9]*" : undefined}
                required={i < 6}
              />
            </label>
          ))}
          <label>
            Serviço de interesse
            <select name="area" defaultValue={area}>
              {areas.map((a) => (
                <option key={a} value={a}>
                  {a === "BPO" ? "BPO Financeiro" : a}
                </option>
              ))}
            </select>
          </label>
          <label>
            Principal dificuldade empresarial
            <textarea name="dificuldade" maxLength={1800} required />
          </label>
          <div>
            <label>
              <input type="checkbox" name="indicado" /> Cheguei por indicação
            </label>
            <label>
              <input type="checkbox" name="aceite" required /> Autorizo o uso
              dos dados para contato conforme a{" "}
              <a href="/privacidade">política de privacidade</a>.
            </label>
          </div>
          <button className="acao" disabled={msg === "Registrando…"}>
            Solicitar diagnóstico
          </button>
        </form>
      )}
      <p role="status">{msg}</p>
      {link && (
        <a className="acao" href={link}>
          Continuar no WhatsApp
        </a>
      )}
    </section>
  );
}
