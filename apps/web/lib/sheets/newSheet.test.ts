import { describe, expect, it } from "vitest";
import type { SheetTemplate } from "./ficha/model";
import { newSheet } from "./newSheet";
import type { SheetModel } from "./template";

const ap = { tipo: "barra" } as never;
const model = (raiz: unknown[]) => ({ config: { versao: 3, slots: [], moedas: [], raiz } as unknown as SheetTemplate }) as SheetModel;

describe("newSheet", () => {
  it("a vida da entrada vai no recurso que é a vida, mesmo que não seja o primeiro", () => {
    const s = newSheet(model([{ id: "m", tipo: "recurso", key: "mana", label: "Mana", max: "6", cor: "#00f", aparencia: ap }, { id: "v", tipo: "recurso", key: "vida", label: "Vida", cor: "#f00", aparencia: ap }]), 20);
    expect(s.valores.v).toEqual({ atual: 20, max: 20 });
    expect(s.valores.m).toEqual({ atual: 6 });
  });

  it("máximo fixo no modelo: a vida enche até ele, sem passar", () => {
    expect(newSheet(model([{ id: "v", tipo: "recurso", key: "vida", label: "Vida", max: "12", cor: "#f00", aparencia: ap }]), 20).valores.v).toEqual({ atual: 12 });
    expect(newSheet(model([{ id: "v", tipo: "recurso", key: "vida", label: "Vida", max: "12", cor: "#f00", aparencia: ap }]), 7).valores.v).toEqual({ atual: 7 });
  });

  it("sem vida inicial, os recursos começam cheios", () => {
    expect(newSheet(model([{ id: "v", tipo: "recurso", key: "vida", label: "Vida", max: "12", cor: "#f00", aparencia: ap }])).valores.v).toEqual({ atual: 12 });
  });
});
