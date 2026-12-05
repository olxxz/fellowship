// A vida de uma ficha, para o mapa: o banco não sabe ler o modelo (ele é livre), então quem salva a ficha calcula
// aqui a vida atual e máxima e grava junto (characters.vida_atual / vida_max). O token do personagem mostra a partir
// delas, do jeito que o mestre escolheu (barra, números, estado ou nada).
import { normKey } from "../expr";
import { computeSheet } from "./compute";
import type { SheetTemplate, SheetValues } from "./model";
import { scopeNodes } from "./tree";

/** Chaves que costumam ser a vida, na ordem de preferência (já normalizadas: sem acento, espaço nem sublinhado). */
const HP_KEYS = ["vida", "pv", "hp", "pontosdevida", "pontosvida", "saude", "vitalidade"];
const HP_LABEL = /\b(vida|pv|hp|pontos de vida|sa[uú]de|vitalidade)\b/i;

export interface Vitals {
  atual: number;
  max: number;
}

/** O recurso da raiz da ficha que é a vida (pela chave e, sem achar, pelo nome); null se o modelo não tem. */
export function hpNode(t: SheetTemplate) {
  const resources = scopeNodes(t.raiz).filter((n) => n.tipo === "recurso");
  for (const k of HP_KEYS) {
    const hit = resources.find((n) => normKey(n.key) === k);
    if (hit) return hit;
  }
  return resources.find((n) => HP_LABEL.test(n.label)) ?? null;
}

const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, Math.round(n)));

/**
 * Vida atual e máxima da ficha, já nos limites que o banco aceita. null: o modelo não tem vida, ou o máximo é zero
 * (ficha ainda não preenchida); o token então não mostra barra.
 */
export function sheetVitals(t: SheetTemplate, s: SheetValues, automation: boolean): Vitals | null {
  const node = hpNode(t);
  if (!node) return null;
  const calc = computeSheet(t, s, automation).root.nodes[node.id];
  if (!calc || !calc.max || calc.max <= 0) return null;
  return { atual: clamp(calc.valor, -9999, 99999), max: clamp(calc.max, 1, 99999) };
}

/** As colunas para gravar junto com a ficha. */
export function vitalsColumns(t: SheetTemplate, s: SheetValues, automation: boolean) {
  const v = sheetVitals(t, s, automation);
  return { vida_atual: v?.atual ?? null, vida_max: v?.max ?? null };
}
