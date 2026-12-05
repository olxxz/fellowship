import { describe, expect, it } from "vitest";
import type { SheetTemplate, SheetValues } from "./model";
import { changeValue, findCountable } from "./values";

const ap = { tipo: "barra" } as never;
const t = {
  versao: 3,
  slots: [],
  moedas: [],
  raiz: [
    { id: "v", tipo: "recurso", key: "vida", label: "Pontos de Vida", max: "10", cor: "#f00", aparencia: ap },
    { id: "m", tipo: "recurso", key: "mana", label: "Mana", cor: "#00f", aparencia: ap },
    { id: "e", tipo: "trilha", key: "estresse", label: "Estresse", max: "5", cor: "#000", aparencia: ap },
    { id: "c", tipo: "contador", key: "flechas", label: "Flechas", min: "0", max: "20", cor: "#000", aparencia: ap },
    { id: "x", tipo: "numero", key: "xp", label: "XP" },
  ],
} as unknown as SheetTemplate;
const sheet = (valores: SheetValues["valores"] = {}): SheetValues => ({ v: 3, valores });

describe("changeValue", () => {
  it("soma e troca o atual do recurso; curar não passa do máximo; vida pode ficar negativa", () => {
    expect(changeValue(t, sheet({ v: { atual: 7 } }), "vida", { mode: "add", amount: -5 }, true)!.valores.v).toEqual({ atual: 2 });
    expect(changeValue(t, sheet({ v: { atual: 7 } }), "vida", { mode: "add", amount: 50 }, true)!.valores.v).toEqual({ atual: 10 });
    expect(changeValue(t, sheet({ v: { atual: 2 } }), "vida", { mode: "add", amount: -5 }, true)!.valores.v).toEqual({ atual: -3 });
    expect(changeValue(t, sheet({ v: { atual: 2 } }), "vida", { mode: "set", amount: 6 }, true)!.valores.v).toEqual({ atual: 6 });
  });

  it("máximo escrito na ficha também limita", () => {
    expect(changeValue(t, sheet({ m: { atual: 3, max: 8 } }), "mana", { mode: "add", amount: 20 }, true)!.valores.m).toEqual({ atual: 8, max: 8 });
  });

  it("trilha e contador ficam entre o mínimo e o máximo; número livre não tem limite", () => {
    expect(changeValue(t, sheet({ e: 4 }), "estresse", { mode: "add", amount: 3 }, true)!.valores.e).toBe(5);
    expect(changeValue(t, sheet({ e: 1 }), "estresse", { mode: "add", amount: -3 }, true)!.valores.e).toBe(0);
    expect(changeValue(t, sheet({ c: 2 }), "flechas", { mode: "add", amount: -5 }, true)!.valores.c).toBe(0);
    expect(changeValue(t, sheet({ x: 10 }), "xp", { mode: "add", amount: 990 }, true)!.valores.x).toBe(1000);
  });

  it("variável que a ficha não tem: null", () => {
    expect(changeValue(t, sheet(), "sanidade", { mode: "add", amount: 1 }, true)).toBeNull();
  });
});

describe("findCountable", () => {
  it("acha pela chave, pelo nome (sem acento nem espaço) e pelo começo, se for um só", () => {
    expect(findCountable(t, "vida")?.id).toBe("v");
    expect(findCountable(t, "pontos de vida")?.id).toBe("v");
    expect(findCountable(t, "Estresse")?.id).toBe("e");
    expect(findCountable(t, "fle")?.id).toBe("c");
    expect(findCountable(t, "m")?.id).toBe("m");
    expect(findCountable(t, "")).toBeNull();
    expect(findCountable(t, "sanidade")).toBeNull();
  });
});
