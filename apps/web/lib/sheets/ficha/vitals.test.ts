import { describe, expect, it } from "vitest";
import { defaultDndConfig } from "../template";
import { dndTemplate, dndValues } from "./convert";
import type { SheetTemplate, SheetValues } from "./model";
import { presetById } from "./presets";
import { hpNode, sheetVitals, vitalsColumns } from "./vitals";

const tpl = (raiz: SheetTemplate["raiz"]): SheetTemplate => ({ versao: 3, raiz, slots: [], moedas: [] });
const vals = (valores: SheetValues["valores"]): SheetValues => ({ v: 3, valores });

describe("vida da ficha para o mapa", () => {
  it("acha a vida pela chave (pv, hp, vida…) e, sem chave conhecida, pelo nome", () => {
    const pv = tpl([{ tipo: "recurso", id: "a", key: "mana", label: "Mana", cor: "#00f", aparencia: { tipo: "barra" } }, { tipo: "recurso", id: "b", key: "pv", label: "PV", cor: "#f00", aparencia: { tipo: "barra" } }]);
    expect(hpNode(pv)?.id).toBe("b");
    const byLabel = tpl([{ tipo: "recurso", id: "c", key: "folego", label: "Pontos de vida", cor: "#f00", aparencia: { tipo: "barra" } }]);
    expect(hpNode(byLabel)?.id).toBe("c");
    expect(hpNode(tpl([{ tipo: "recurso", id: "d", key: "mana", label: "Mana", cor: "#00f", aparencia: { tipo: "barra" } }]))).toBeNull();
  });

  it("calcula atual e máximo (máximo por fórmula do modelo)", () => {
    const t = tpl([
      { tipo: "atributo", id: "x", key: "corpo", label: "Corpo" },
      { tipo: "recurso", id: "v", key: "vida", label: "Vida", cor: "#f00", max: "10 + {corpo} * 2", aparencia: { tipo: "barra" } },
    ]);
    expect(sheetVitals(t, vals({ x: { valor: 3, bonus: 0 }, v: { atual: 7 } }), true)).toEqual({ atual: 7, max: 16 });
    // Máximo zero (ficha sem preencher): sem vida para mostrar.
    const free = tpl([{ tipo: "recurso", id: "v", key: "vida", label: "Vida", cor: "#f00", aparencia: { tipo: "barra" } }]);
    expect(sheetVitals(free, vals({}), true)).toBeNull();
    expect(vitalsColumns(free, vals({}), true)).toEqual({ vida_atual: null, vida_max: null });
    expect(sheetVitals(free, vals({ v: { atual: -3, max: 12.4 } }), true)).toEqual({ atual: -3, max: 12 });
  });

  it("D&D convertido e os modelos prontos com vida", () => {
    const t = dndTemplate(defaultDndConfig());
    const v = dndValues(t, { nivel: 5, atributos: {}, salvaguardas: [], pericias: {}, pv: { atual: 30, max: 38, temp: 0 }, moedas: {} });
    expect(sheetVitals(t, v, true)).toEqual({ atual: 30, max: 38 });
    for (const id of ["simples", "homebrew", "dnd"]) expect(hpNode(presetById(id)!.make())).not.toBeNull();
  });
});
