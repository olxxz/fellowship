"use server";

import type { CampaignSystem, CustomSheetTemplate } from "@fellowship/db";
import { revalidatePath } from "next/cache";
import { requireAccount } from "@/lib/app/queries";
import { campaignAppHref } from "@/lib/routes";
import { newSheet } from "@/lib/sheets/newSheet";
import { noteId } from "@/lib/sheets/notes";
import { vitalsColumns } from "@/lib/sheets/ficha/vitals";
import { sheetModel } from "@/lib/sheets/template";

// Ficha ↔ compêndio: as duas ações que precisam do servidor (o resto, ligar e desligar, é uma chamada direta).

type Result<T> = { error: string } | ({ error?: undefined } & T);

const fail = (error: { code?: string; message: string } | null, fallback: string) =>
  error?.code === "42501" || /^Só /.test(error?.message ?? "") ? (error?.message ?? fallback) : error?.message && !/^(JWT|permission)/i.test(error.message) ? error.message : fallback;

/** Põe a ficha no compêndio do Cenário (uma entrada "personagem" ligada a ela). Devolve o nº da entrada. */
export async function putCharacterInCompendiumAction(spaceId: string, characterId: string): Promise<Result<{ entryId: string; number: number }>> {
  const { supabase } = await requireAccount();
  const { data: id, error } = await supabase.rpc("create_entry_from_character", { p_character: characterId });
  if (error || typeof id !== "string") return { error: fail(error, "Não foi possível pôr no compêndio.") };
  const { data: e } = await supabase.from("compendium_entries").select("number").eq("id", id).maybeSingle<{ number: number }>();
  revalidatePath(`/c/${spaceId}/compendio`);
  return { entryId: id, number: e?.number ?? 0 };
}

/**
 * Cria a ficha de um personagem ou criatura do compêndio nesta campanha (NPC escondido, no modelo da campanha, com a
 * vida da entrada e o texto dela nas notas) e liga as duas.
 */
export async function createSheetFromEntryAction(spaceId: string, campaignId: string, entryId: string): Promise<Result<{ characterId: string }>> {
  const { supabase } = await requireAccount();
  const [{ data: entry }, { data: camp }] = await Promise.all([
    supabase.from("compendium_entries").select("id, kind, name, color, image_url, summary, body, data").eq("id", entryId).maybeSingle<{ id: string; kind: string; name: string; color: string; image_url: string | null; summary: string; body: string; data: Record<string, unknown> }>(),
    supabase.from("campaigns").select("system, template_id, sheet_automation").eq("id", campaignId).maybeSingle<{ system: CampaignSystem; template_id: string | null; sheet_automation: boolean | null }>(),
  ]);
  if (!entry || !camp) return { error: "Entrada ou campanha não encontrada." };
  if (entry.kind !== "personagem" && entry.kind !== "criatura") return { error: "Só personagens e criaturas têm ficha." };
  const { data: tpl } = camp.template_id
    ? await supabase.from("sheet_templates").select("id, owner_id, name, base, config, updated_at").eq("id", camp.template_id).maybeSingle<CustomSheetTemplate>()
    : { data: null };
  const model = sheetModel(camp.system, tpl);
  const hp = Number(entry.data?.vida) || null;
  const sheet = newSheet(model, hp);
  const notes = [entry.summary, entry.body].filter(Boolean).join("\n\n").slice(0, 20000);
  if (notes) sheet.anotacoes = [{ id: noteId(), tipo: "texto", titulo: "", texto: notes }];
  const { data: created, error } = await supabase
    .from("characters")
    .insert({ campaign_id: campaignId, owner_id: null, kind: "npc", name: entry.name, color: entry.color, portrait_url: entry.image_url, template: "blocos", revealed: false, sheet, ...vitalsColumns(model.config, sheet, camp.sheet_automation ?? true) })
    .select("id")
    .single<{ id: string }>();
  if (error || !created) return { error: error?.code === "42501" ? "Só o mestre cria fichas de NPC." : "Não foi possível criar a ficha." };
  const link = await supabase.rpc("link_character_entry", { p_character: created.id, p_entry: entryId });
  if (link.error) {
    // Sem a ligação, a ficha nova não serve para isto: desfaz.
    await supabase.from("characters").delete().eq("id", created.id);
    return { error: fail(link.error, "Não foi possível ligar a ficha à entrada.") };
  }
  revalidatePath(campaignAppHref(spaceId, campaignId), "layout");
  return { characterId: created.id };
}
