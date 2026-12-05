import { computeSheet } from "./ficha/compute";
import { scopeNodes } from "./ficha/tree";
import { hpNode } from "./ficha/vitals";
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
  // A vida inicial vai no recurso que é a vida (pela chave ou nome); sem um, no primeiro recurso.
  const hpId = (hpNode(t) ?? resources[0])?.id;
  resources.forEach((n) => {
    const max = calc.root.nodes[n.id]?.max ?? 0;
    // XP e afins (com regra de transbordo) começam do zero; vida e mana, cheias.
    const full = n.tipo === "recurso" && !n.regra;
    if (n.id === hpId && hp && hp > 0) {
      // Máximo fixado pelo modelo: a vida enche até ele (nunca passa). Sem máximo fixo, a ficha passa a ter o da entrada.
      if (n.max?.trim()) s.valores[n.id] = { atual: max > 0 ? Math.min(hp, max) : hp };
      else s.valores[n.id] = { atual: hp, max: hp };
    } else if (full && max > 0) s.valores[n.id] = { atual: max };
  });
  return s;
}
