import {
  areas,
  cidades,
  hubs,
  type Area,
  diretores,
} from "../../lib/site/catalogo";
import { linkWa } from "../../lib/site/tipos";
import { Formulario, Privacidade } from "./Interacoes";
import "./site.css";
export function Extras({
  id,
  phones,
}: {
  id: string;
  phones: Record<Area, string>;
}) {
  const contact = id === "contato",
    bpo = id === hubs[2],
    area = bpo ? "BPO" : contact ? "Consultoria" : "Contabilidade";
  const d = diretores[bpo ? 1 : 0];
  return (
    <div className="pv">
      {contact ? (
        <>
          <h2>Atendimento por equipe</h2>
          <div className="faixa">
            {areas.map((a) => (
              <a key={a} href={linkWa(phones[a], a)}>
                {a} · +{phones[a]}
              </a>
            ))}
          </div>
          <h3>Onde atendemos</h3>
          <p>{cidades.join(" · ")}</p>
        </>
      ) : (
        <section>
          <h2>{bpo ? "Acompanhamento financeiro" : "Atendimento contábil"}</h2>
          <p>
            <a href={"/" + d.id}>{d.nome}</a> · {d.cargo}
          </p>
          {bpo && (
            <p>
              Nas reuniões de acompanhamento, revisamos cobranças, indicadores e
              o fluxo de caixa realizado e projetado. As conciliações e
              relatórios também apoiam o fechamento contábil.
            </p>
          )}
          <a href={linkWa(phones[area], area)} className="acao">
            {bpo
              ? "Quero organizar o financeiro da minha empresa"
              : "Conversar com a equipe de Contabilidade"}
          </a>
        </section>
      )}
      <Formulario area={area} />
      <Privacidade />
    </div>
  );
}
