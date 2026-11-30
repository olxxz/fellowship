"use client";

import type { Character } from "@fellowship/db";
import { emptyDnd } from "@/lib/sheets/dnd";
import { emptyHomebrew } from "@/lib/sheets/homebrew";
import type { SheetModel } from "@/lib/sheets/template";
import { getBrowserClient } from "@/lib/supabase/client";

/** Cria uma ficha de NPC (escondida dos jogadores) na campanha, com o modelo de ficha dela. Devolve o id. */
export async function createNpc(campaignId: string, model: SheetModel, input: { name: string; color?: string; portrait?: string | null; notes?: string; hp?: number | null }) {
  const sheet = (model.system === "dnd2024" ? emptyDnd(model.config.abilities) : emptyHomebrew(model.config)) as unknown as Record<string, unknown>;
  if (input.notes) sheet.notas = input.notes;
  if (input.hp && model.system !== "dnd2024") sheet.hp = { atual: input.hp, max: input.hp };
  const { data, error } = await getBrowserClient()
    .from("characters")
    .insert({ campaign_id: campaignId, owner_id: null, kind: "npc", name: input.name.slice(0, 80), color: /^#[0-9a-f]{6}$/i.test(input.color ?? "") ? input.color!.toLowerCase() : "#9b9ba5", portrait_url: input.portrait ?? null, template: model.system, revealed: false, sheet })
    .select("id")
    .single<Pick<Character, "id">>();
  if (error || !data) throw new Error(error?.message ?? "Não foi possível criar a ficha.");
  return data.id;
}
