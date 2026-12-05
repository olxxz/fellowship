import { describe, expect, it } from "vitest";
import type { SheetTemplate } from "@/lib/sheets/ficha/model";
import { cardData } from "./actor";

const ap = { tipo: "barra" } as never;
const t = {
  versao: 3,
  slots: [],
  moedas: [],
  raiz: [
    { id: "m", tipo: "recurso", key: "mana", label: "Mana", max: "6", cor: "#00f", aparencia: ap },
    { id: "v", tipo: "recurso", key: "vida", label: "Vida", max: "12", cor: "#f00", aparencia: ap },
    { id: "f", tipo: "atributo", key: "forca", label: "Força", mod: "floor(({valor} - 10) / 2)" },
    { id: "a", tipo: "atributo", key: "agilidade", label: "Agilidade", teste: "2d6 + {total}" },
    { id: "x", tipo: "numero", key: "xp", label: "XP" },
    { id: "b", tipo: "contador", key: "balas", label: "Balas", min: "0", max: "6", cor: "#fa0", aparencia: ap },
  ],
} as unknown as SheetTemplate;

describe("cardData", () => {
  it("vida primeiro, depois recursos, contadores e números; atributos viram rolagens com o modificador ou o total", () => {
    const d = cardData(t, { v: 3, valores: { v: { atual: 7 }, m: { atual: 2 }, f: { valor: 14, bonus: 0 }, a: { valor: 3, bonus: 0 }, x: 120, b: 4 } }, true);
    expect(d.meters.map((m) => [m.key, m.valor, m.max])).toEqual([
      ["vida", 7, 12],
      ["mana", 2, 6],
      ["balas", 4, 6],
      ["xp", 120, null],
    ]);
    expect(d.rolls.map((r) => [r.label, r.badge, r.formula.replace(/\s+/g, "")])).toEqual([
      ["Força", "+2", "1d20+14"],
      ["Agilidade", "3", "2d6+3"],
    ]);
  });
});
