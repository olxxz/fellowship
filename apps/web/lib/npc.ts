"use client";

import type { Character } from "@fellowship/db";
import { newSheet } from "@/lib/sheets/newSheet";
import { noteId } from "@/lib/sheets/notes";
import type { SheetModel } from "@/lib/sheets/template";
import { getBrowserClient } from "@/lib/supabase/client";

/** Cria uma ficha de NPC (escondida dos jogadores) na campanha, com o modelo de ficha dela. Devolve o id. */
export async function createNpc(campaignId: string, model: SheetModel, input: { name: string; color?: string; portrait?: string | null; notes?: string; hp?: number | null }) {
  const sheet = newSheet(model, input.hp);
  if (input.notes) sheet.anotacoes = [{ id: noteId(), tipo: "texto", titulo: "", texto: input.notes }];
  const { data, error } = await getBrowserClient()
    .from("characters")
    .insert({ campaign_id: campaignId, owner_id: null, kind: "npc", name: input.name.slice(0, 80), color: /^#[0-9a-f]{6}$/i.test(input.color ?? "") ? input.color!.toLowerCase() : "#9b9ba5", portrait_url: input.portrait ?? null, template: model.system, revealed: false, sheet })
    .select("id")
    .single<Pick<Character, "id">>();
  if (error || !data) throw new Error(error?.message ?? "Não foi possível criar a ficha.");
  return data.id;
}
