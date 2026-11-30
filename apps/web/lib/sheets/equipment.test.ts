import { describe, expect, it } from "vitest";
import { DEFAULT_SLOTS, TWO_HANDS, applyEquip, planEquip, resolveSlot, suggestedSlot } from "./equipment";
import { doubleDice, type InventoryItem } from "./inventory";

const item = (id: string, p: Partial<InventoryItem> = {}): InventoryItem => ({ id, nome: id, kind: "item", equipado: false, qtd: 1, efeitos: [], ...p });

describe("encaixes", () => {
  it("entende nomes e apelidos", () => {
    expect(resolveSlot("Mainhand", DEFAULT_SLOTS)).toBe("principal");
    expect(resolveSlot("brinco", DEFAULT_SLOTS)).toBe("orelhas");
    expect(resolveSlot("Duas mãos", DEFAULT_SLOTS)).toBe(TWO_HANDS);
    expect(resolveSlot("asa", DEFAULT_SLOTS)).toBeNull();
    expect(suggestedSlot(item("martelo", { kind: "arma" }), DEFAULT_SLOTS)).toBe("principal");
  });

  it("dois brincos avulsos cabem; um par ocupa as duas orelhas", () => {
    let inv = [item("b1", { encaixe: "orelhas" }), item("b2", { encaixe: "orelhas" }), item("par", { encaixe: "orelhas", ocupa: 2 })];
    inv = applyEquip(inv, "b1", "orelhas");
    expect(planEquip(inv, inv[1]!, "orelhas", DEFAULT_SLOTS).ok).toBe(true);
    inv = applyEquip(inv, "b2", "orelhas");
    const plan = planEquip(inv, inv[2]!, "orelhas", DEFAULT_SLOTS);
    expect(plan.ok).toBe(false);
    if (!plan.ok) expect(plan.conflicts.map((x) => x.id)).toEqual(["b1", "b2"]);
  });

  it("arma de duas mãos tira o que está nas duas mãos", () => {
    let inv = [item("espada", { kind: "arma" }), item("escudo", { encaixe: "secundaria" }), item("montante", { kind: "arma", encaixe: "duas mãos" })];
    inv = applyEquip(applyEquip(inv, "espada", "principal"), "escudo", "secundaria");
    const plan = planEquip(inv, inv[2]!, TWO_HANDS, DEFAULT_SLOTS);
    expect(plan.ok).toBe(false);
    if (!plan.ok) {
      expect(plan.conflicts.map((x) => x.id).sort()).toEqual(["escudo", "espada"]);
      inv = applyEquip(inv, "montante", TWO_HANDS, { swap: plan.conflicts });
      expect(inv.filter((x) => x.equipado).map((x) => x.id)).toEqual(["montante"]);
    }
  });
});

describe("crítico", () => {
  it("dobra os dados e mantém o bônus fixo", () => {
    expect(doubleDice("3d4 + 2")).toBe("6d4 + 2");
    expect(doubleDice("d8 + 1d6")).toBe("2d8 + 2d6");
  });
});
