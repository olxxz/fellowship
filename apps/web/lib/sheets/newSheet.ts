import { emptyBlockSheet } from "./blocks";
import { emptyDnd } from "./dnd";
import { emptyHomebrew } from "./homebrew";
import type { SheetModel } from "./template";

/** Ficha vazia de um personagem novo, conforme o modelo da campanha. `hp`: vida inicial (NPC criado de um token). */
export function newSheet(model: SheetModel, hp?: number | null): Record<string, unknown> {
  if (model.system === "dnd2024") {
    const s = emptyDnd(model.config.abilities);
    if (hp) s.pv = { atual: hp, max: hp, temp: 0 };
    return s as unknown as Record<string, unknown>;
  }
  if (model.system === "blocos") {
    const s = emptyBlockSheet();
    const first = model.config.blocos.flatMap((b) => (b.kind === "recursos" ? b.recursos : []))[0];
    if (hp && first) s.recursos[first.key] = { atual: hp, max: hp };
    return s as unknown as Record<string, unknown>;
  }
  const s = emptyHomebrew(model.config);
  if (hp) s.hp = { atual: hp, max: hp };
  return s as unknown as Record<string, unknown>;
}
