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
  /** Sem máximo (número livre, contador sem teto): só o número, sem barra. */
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

/** Quantas barras aparecem sem a pessoa escolher (a vida e as seguintes). */
export const DEFAULT_METERS = 3;
const MAX_ROLLS = 8;
const signed = (n: number) => (n >= 0 ? `+${n}` : `${n}`);

/**
 * Tudo o que pode virar barra (recursos, trilhas, contadores e números da raiz; a vida primeiro) e os atributos,
 * que rolam. Quem mostra escolhe quais barras aparecem (`DEFAULT_METERS` primeiras, sem escolha).
 */
export function cardData(t: SheetTemplate, s: SheetValues, automation: boolean): { meters: CardMeter[]; rolls: CardRoll[] } {
  const calc = computeSheet(t, s, automation);
  const nodes = scopeNodes(t.raiz);
  const hp = hpNode(t);
  const countable = nodes.filter(
    (n): n is Extract<SheetNode, { tipo: "recurso" | "trilha" | "contador" | "numero" }> => n.tipo === "recurso" || n.tipo === "trilha" || n.tipo === "contador" || n.tipo === "numero",
  );
  // Com barra primeiro (recurso, trilha), depois contador e número; a vida na frente de tudo.
  const rank = (n: (typeof countable)[number]) => (hp && n.id === hp.id ? 0 : n.tipo === "recurso" ? 1 : n.tipo === "trilha" ? 2 : n.tipo === "contador" ? 3 : 4);
  const ordered = countable.map((n, i) => ({ n, i })).sort((a, b) => rank(a.n) - rank(b.n) || a.i - b.i).map((x) => x.n);
  const meters = ordered.map((n) => {
    const c = calc.root.nodes[n.id];
    const max = c?.max !== undefined && c.max > 0 ? c.max : null;
    return { key: n.key, label: n.label, valor: c?.valor ?? 0, max, cor: "cor" in n ? n.cor : "#8a8b96" };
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
