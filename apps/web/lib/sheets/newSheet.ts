import { computeSheet } from "./ficha/compute";
import { scopeNodes } from "./ficha/tree";
import type { SheetNode, SheetValues } from "./ficha/model";
import type { SheetModel } from "./template";

/**
 * Ficha vazia de um personagem novo, no modelo da campanha: os recursos começam cheios (no máximo calculado).
 * `hp`: vida inicial (NPC criado de um token), que vai para o primeiro recurso.
 */
export function newSheet(model: SheetModel, hp?: number | null): SheetValues {
  const t = model.config;
  const s: SheetValues = { v: 3, valores: {} };
  const calc = computeSheet(t, s, true);
  const resources = scopeNodes(t.raiz as SheetNode[]).filter((n) => n.tipo === "recurso");
  resources.forEach((n, i) => {
    const max = calc.root.nodes[n.id]?.max ?? 0;
    // XP e afins (com regra de transbordo) começam do zero; vida e mana, cheias.
    const full = n.tipo === "recurso" && !n.regra;
    if (i === 0 && hp) s.valores[n.id] = { atual: hp, ...(n.tipo === "recurso" && n.max?.trim() ? {} : { max: hp }) };
    else if (full && max > 0) s.valores[n.id] = { atual: max };
  });
  return s;
}
