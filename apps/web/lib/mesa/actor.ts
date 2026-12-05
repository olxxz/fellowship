// O que o cartão do personagem no HUD mostra de uma ficha: os recursos do alto (vida, mana, estamina…) e as
// rolagens rápidas (atributos). Lido do modelo da campanha, que é livre: nada aqui conhece um sistema específico.
import { computeSheet } from "@/lib/sheets/ficha/compute";
import type { SheetNode, SheetTemplate, SheetValues } from "@/lib/sheets/ficha/model";
import { scopeNodes } from "@/lib/sheets/ficha/tree";
import { resolveBands, rollFor } from "@/lib/sheets/ficha/values";
import { hpNode } from "@/lib/sheets/ficha/vitals";
import type { ResolvedBand } from "@fellowship/core";

export interface CardMeter {
  key: string;
  label: string;
  valor: number;
  max: number | null;
  cor: string;
}

export interface CardRoll {
  key: string;
  label: string;
  /** O que aparece no botão: o modificador (+2) ou o total. */
  badge: string;
  formula: string;
  faixas: ResolvedBand[];
}

const MAX_METERS = 4;
const MAX_ROLLS = 8;
const signed = (n: number) => (n >= 0 ? `+${n}` : `${n}`);

/** Recursos (a vida primeiro), trilhas e contadores da raiz; e os atributos, que rolam. */
export function cardData(t: SheetTemplate, s: SheetValues, automation: boolean): { meters: CardMeter[]; rolls: CardRoll[] } {
  const calc = computeSheet(t, s, automation);
  const nodes = scopeNodes(t.raiz);
  const hp = hpNode(t);
  const countable = nodes.filter((n): n is Extract<SheetNode, { tipo: "recurso" | "trilha" | "contador" }> => n.tipo === "recurso" || n.tipo === "trilha" || n.tipo === "contador");
  const ordered = hp ? [...countable.filter((n) => n.id === hp.id), ...countable.filter((n) => n.id !== hp.id)] : countable;
  const meters = ordered.slice(0, MAX_METERS).map((n) => {
    const c = calc.root.nodes[n.id];
    return { key: n.key, label: n.label, valor: c?.valor ?? 0, max: c?.max ?? null, cor: n.cor };
  });
  const rolls: CardRoll[] = [];
  for (const n of nodes) {
    if (n.tipo !== "atributo" || rolls.length >= MAX_ROLLS) continue;
    const req = rollFor(n, calc, s);
    if (!req) continue;
    const c = calc.root.nodes[n.id];
    rolls.push({ key: n.key, label: n.label, badge: c?.mod !== null && c?.mod !== undefined ? signed(c.mod) : String(c?.valor ?? 0), formula: req.formula, faixas: resolveBands(req.faixas, calc, req) });
  }
  return { meters, rolls };
}
