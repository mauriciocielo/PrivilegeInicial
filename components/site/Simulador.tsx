"use client";
import { useState } from "react";
import { calcular, simulacoes } from "../../lib/site/calculos";
export default function Simulador() {
  const [i, set] = useState(0),
    [res, resultado] = useState("");
  const [, fields, label, info] = simulacoes[i];
  return (
    <section>
      <h2>Simule com seus números</h2>
      <label>
        Ferramenta
        <select
          onChange={(e) => {
            set(+e.target.value);
            resultado("");
          }}
        >
          {simulacoes.map(([nome], n) => (
            <option key={nome} value={n}>
              {nome}
            </option>
          ))}
        </select>
      </label>
      <form
        key={i}
        onChange={() => resultado("")}
        onSubmit={(e) => {
          e.preventDefault();
          const n = calcular(
            i,
            [...new FormData(e.currentTarget).values()].map((x) => Number(x)),
          );
          resultado(
            n === null
              ? "Confira os valores e as condições do cálculo."
              : label +
                  " — " +
                  n.toLocaleString("pt-BR", {
                    maximumFractionDigits: 2,
                    minimumFractionDigits: 2,
                    ...([0, 2, 4, 6].includes(i)
                      ? { style: "currency", currency: "BRL" }
                      : {}),
                  }),
          );
        }}
      >
        <p>{info}</p>
        <div className="dupla">
          {fields.split("|").map((f) => (
            <label key={f}>
              {f}
              <input type="number" name={f} step="any" required />
            </label>
          ))}
        </div>
        <button className="acao">Calcular</button>
        <h3 role="status">{res}</h3>
      </form>
      <a href="#diagnostico">Solicitar análise personalizada →</a>
    </section>
  );
}
