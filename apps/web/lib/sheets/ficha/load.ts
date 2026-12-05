// Lê a ficha guardada de um personagem em qualquer formato (árvore v3, blocos v2, homebrew e D&D antigos) como
// valores da árvore do modelo atual. Usado na tela e no servidor (o mestre dando XP), para valer a mesma regra.
import type { CampaignSystem } from "@fellowship/db";
import { normalizeBlockSheet } from "../blocks";
import { dndValues, homebrewValues, valuesFromV2 } from "./convert";
import type { SheetTemplate, SheetValues } from "./model";
import { isValuesV3, normalizeValues } from "./normalize";

export function loadValues(config: SheetTemplate, sheet: unknown, template: CampaignSystem): SheetValues {
  const raw = (sheet && typeof sheet === "object" ? sheet : {}) as Record<string, unknown> & { legado?: SheetValues["legado"] };
  if (isValuesV3(raw)) return normalizeValues(raw);
  if ((raw as { v?: number }).v === 2) return { ...valuesFromV2(config, normalizeBlockSheet(raw)), ...(raw.legado ? { legado: raw.legado } : {}) };
  return template === "dnd2024" ? dndValues(config, raw) : homebrewValues(config, raw);
}
