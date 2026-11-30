import { describe, expect, it } from "vitest";
import { PRESETS, computeSheet, emptyBlockSheet, fillVars, fromDnd, fromHomebrew } from "./blocks";

describe("ficha em blocos", () => {
  it("D&D: modificador, proficiência pelo nível e perícia com especialista", () => {
    const cfg = PRESETS.dnd!.make();
    const s = emptyBlockSheet();
    s.campos.nivel = 5;
    s.atributos.sab = { valor: 14, bonus: 0 };
    s.listas["pericias:percepcao"] = { marcado: 2, bonus: 0 };
    const c = computeSheet(cfg, s, true);
    expect(c.attr.sab!.mod).toBe(2);
    expect(c.field.proficiencia).toBe(3);
    // 2 (mod) + 2×3 (especialista)
    expect(c.listItem["pericias:percepcao"]).toBe(8);
    expect(fillVars("1d20 + {mod} + {marcado} * {proficiencia}", c.vars, { mod: 2, marcado: 2 })).toBe("1d20 + 2 + 2 * 3");
  });

  it("automação: itens somam e o máximo do modelo vale; desligada, nada calcula", () => {
    const cfg = PRESETS.homebrew!.make();
    (cfg.blocos.find((b) => b.kind === "recursos") as { recursos: Array<{ key: string; max?: string }> }).recursos[0]!.max = "50 + {Resistência} * 10";
    const s = emptyBlockSheet();
    s.atributos.resistencia = { valor: 3, bonus: 1 };
    s.recursos.hp = { atual: 10, max: 99 };
    s.inventario = [{ id: "a", nome: "Anel", kind: "item", equipado: true, qtd: 1, efeitos: [{ tipo: "bonus", alvo: "Resistência", valor: 2, quando: "equipado" }, { tipo: "bonus", alvo: "HP", valor: 5, quando: "equipado" }] }];
    const on = computeSheet(cfg, s, true);
    expect(on.attr.resistencia!.total).toBe(6);
    expect(on.resourceMax.hp!.max).toBe(50 + 60 + 5);
    const off = computeSheet(cfg, s, false);
    expect(off.attr.resistencia!.total).toBe(4);
    expect(off.resourceMax.hp!.max).toBe(99);
  });

  it("converte as fichas antigas sem perder nada", () => {
    const hb = fromHomebrew({ classe: "Bárbaro", nivel: 8, hp: { atual: 141, max: 146 }, atributos: [{ itens: [{ nome: "Força", valor: 8, bonus: 4 }] }], habilidades: [{ nome: "Fúria", nivel: 2, custo: "10", formula: "1d6", descricao: "" }], pericias: ["Escalar"] });
    expect(hb.campos.classe).toBe("Bárbaro");
    expect(hb.atributos.forca).toEqual({ valor: 8, bonus: 4 });
    expect(hb.colecoes.habilidades![0]!.valores.hab).toBe(2);
    expect(hb.colecoes.pericias![0]!.valores.nome).toBe("Escalar");
    const dd = fromDnd({ atributos: { for: 16 }, salvaguardas: ["for"], pericias: { atletismo: 1 }, pv: { atual: 9, max: 12, temp: 0 } });
    expect(dd.listas["salvaguardas:for"]!.marcado).toBe(1);
    expect(dd.listas["pericias:atletismo"]!.marcado).toBe(1);
    expect(dd.recursos.pv!.max).toBe(12);
  });
});
