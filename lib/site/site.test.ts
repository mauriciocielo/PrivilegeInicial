import { describe, it, expect } from "vitest";
import { calcular } from "./calculos";
import { documento, contato } from "./validar";
import { origem, linkWa } from "./tipos";
import { paginas, telefones, areas } from "./catalogo";
import { rascunhos } from "./rascunhos";
import { rotaSite } from "./rotas";
describe("Site público", () => {
  it("restringe rotas e IDs", () => {
    expect(new Set(paginas.map((p) => p.id)).size).toBe(paginas.length);
    for (const p of paginas)
      expect(rotaSite(p.id === "inicio" ? "/" : "/" + p.id)).toBe(true);
    for (const path of [
      "/consultor/site",
      "/cliente/dados",
      "/api/site/admin",
      "/conteudos/../login",
      "/perfil/abc",
    ])
      expect(rotaSite(path)).toBe(false);
  });
  it("mantém os artigos em revisão", () => {
    expect(rascunhos).toHaveLength(12);
    for (const a of rascunhos) {
      const value = {
        ...a,
        id: "artigo-" + a.id,
        kind: "artigo",
        published: false,
        category: "Contabilidade",
      };
      expect(documento.safeParse(value).success).toBe(true);
      expect(documento.safeParse({ ...value, published: true }).success).toBe(
        false,
      );
    }
  });
  it("separa canais e valida dados", () => {
    expect(areas.map((a) => linkWa(telefones[a], a).split("?")[0])).toEqual([
      "https://wa.me/554630351061",
      "https://wa.me/5546999800010",
      "https://wa.me/5546999209463",
    ]);
    expect(contato.safeParse({ area: "outra" }).success).toBe(false);
    expect(origem("chatgpt", "google.com")).toBe("ChatGPT");
    expect(origem("", "www.google.com")).toBe("Google");
    expect(origem("", "")).toBe("Direto ou desconhecido");
  });
  it("confere sete simulações e entradas inválidas", () => {
    const values = [
      [200, 20],
      [100, 25],
      [80, 10, 10],
      [100, -20],
      [1, 2, 4],
      [100, 50],
      [-50, 30, 10],
    ];
    expect(values.map((v, i) => calcular(i, v))).toEqual([
      1000, 75, 100, -20, -1, 2, -30,
    ]);
    expect(calcular(0, [100, 0])).toBeNull();
    expect(calcular(2, [1, 90, 10])).toBeNull();
    expect(calcular(5, [10, 0])).toBeNull();
  });
});
