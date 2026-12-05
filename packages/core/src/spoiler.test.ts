import { describe, expect, it } from "vitest";
import { hideSpoilers, splitSpoilers } from "./spoiler";

describe("splitSpoilers", () => {
  it("separa os trechos entre || e ||", () => {
    expect(splitSpoilers("o vilão é ||o padre|| e ||a irmã||!")).toEqual([
      { text: "o vilão é ", spoiler: false },
      { text: "o padre", spoiler: true },
      { text: " e ", spoiler: false },
      { text: "a irmã", spoiler: true },
      { text: "!", spoiler: false },
    ]);
  });

  it("texto sem spoiler fica inteiro (e vazio também)", () => {
    expect(splitSpoilers("nada aqui")).toEqual([{ text: "nada aqui", spoiler: false }]);
    expect(splitSpoilers("")).toEqual([{ text: "", spoiler: false }]);
  });

  it("|| sem fechar, ou sem nada dentro, fica como texto", () => {
    expect(splitSpoilers("a || b")).toEqual([{ text: "a || b", spoiler: false }]);
    expect(splitSpoilers("|| || x")).toEqual([{ text: "|| || x", spoiler: false }]);
    expect(splitSpoilers("||a|| b || c")).toEqual([
      { text: "a", spoiler: true },
      { text: " b || c", spoiler: false },
    ]);
  });

  it("barras a mais entram no spoiler", () => {
    expect(splitSpoilers("||||x||")).toEqual([{ text: "||x", spoiler: true }]);
    expect(splitSpoilers("||||")).toEqual([{ text: "||||", spoiler: false }]);
  });

  it("pode ocupar várias linhas", () => {
    expect(splitSpoilers("||linha 1\nlinha 2||")).toEqual([{ text: "linha 1\nlinha 2", spoiler: true }]);
  });
});

describe("hideSpoilers", () => {
  it("troca cada spoiler por [spoiler]", () => {
    expect(hideSpoilers("o vilão é ||o padre||, viu?")).toBe("o vilão é [spoiler], viu?");
    expect(hideSpoilers("sem nada")).toBe("sem nada");
  });
});
