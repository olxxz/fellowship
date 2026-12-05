import { describe, expect, it } from "vitest";
import { parseCommand, resolveTargets } from "./commands";

describe("parseCommand", () => {
  it("texto e comandos de fala não são daqui", () => {
    expect(parseCommand("oi")).toBeNull();
    expect(parseCommand("/o fora do jogo")).toBeNull();
    expect(parseCommand("/s lira psiu")).toBeNull();
  });

  it("ajuda", () => {
    expect(parseCommand("/")).toEqual({ kind: "help" });
    expect(parseCommand("/ajuda")).toEqual({ kind: "help" });
  });

  it("/r com e sem rótulo", () => {
    expect(parseCommand("/r 1d20+5 Percepção")).toEqual({ kind: "roll", formula: "1d20+5", label: "Percepção" });
    expect(parseCommand("/rolar 2d6 + 3")).toEqual({ kind: "roll", formula: "2d6 + 3" });
    expect(parseCommand("/r")).toMatchObject({ kind: "error" });
  });

  it("/add: soma, troca, alvos e grupo", () => {
    expect(parseCommand("/add vida -5")).toEqual({ kind: "add", resource: "vida", mode: "add", amount: -5, targets: null });
    expect(parseCommand("/add vida +3 &Lira, &Bjørn")).toEqual({ kind: "add", resource: "vida", mode: "add", amount: 3, targets: ["Lira", "Bjørn"] });
    expect(parseCommand("/add pontos de vida =10 &grupo")).toEqual({ kind: "add", resource: "pontos de vida", mode: "set", amount: 10, targets: ["grupo"] });
    expect(parseCommand("/add mana 2,5")).toEqual({ kind: "add", resource: "mana", mode: "add", amount: 2.5, targets: null });
    expect(parseCommand("/add xp 350 &Lira &Bjørn")).toEqual({ kind: "add", resource: "xp", mode: "add", amount: 350, targets: ["Lira", "Bjørn"] });
  });

  it("/add errado explica o jeito certo", () => {
    expect(parseCommand("/add vida")).toMatchObject({ kind: "error" });
    expect(parseCommand("/add vida muito")).toMatchObject({ kind: "error" });
    expect(parseCommand("/add vida 0")).toMatchObject({ kind: "error" });
    expect(parseCommand("/add vida =0")).toMatchObject({ kind: "add", mode: "set", amount: 0 });
    expect(parseCommand("/add vida 5 &")).toMatchObject({ kind: "error" });
  });
});

describe("resolveTargets", () => {
  const chars = [
    { id: "1", name: "Lira", kind: "pc" as const },
    { id: "2", name: "Bjørn Edgardson", kind: "pc" as const },
    { id: "3", name: "Lobo", kind: "npc" as const },
    { id: "4", name: "Lobo Alfa", kind: "npc" as const, number: 12 },
  ];
  it("pelo nome, sem acento, pelo começo único; grupo = personagens dos jogadores", () => {
    expect(resolveTargets(["lira", "bjørn"], chars)).toEqual({ ids: ["1", "2"], unknown: [], ambiguous: [] });
    expect(resolveTargets(["grupo"], chars).ids.sort()).toEqual(["1", "2"]);
    expect(resolveTargets(["Lobo"], chars).ids).toEqual(["3"]);
    expect(resolveTargets(["Lo"], chars)).toEqual({ ids: [], unknown: [], ambiguous: ["Lo"] });
    expect(resolveTargets(["Kael"], chars)).toEqual({ ids: [], unknown: ["Kael"], ambiguous: [] });
    expect(resolveTargets(["12"], chars).ids).toEqual(["4"]);
    expect(resolveTargets(["99"], chars).unknown).toEqual(["99"]);
  });
});
