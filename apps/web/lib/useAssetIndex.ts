"use client";

import { useEffect, useState } from "react";
import { getBrowserClient } from "@/lib/supabase/client";

/** Algo do Cenário com nº (entrada do compêndio ou personagem), para menções (&12) e atalhos. */
export interface AssetRef {
  id: string;
  number: number;
  name: string;
  /** Tipo da entrada, ou "pc"/"npc" para personagens de campanha. */
  kind: string;
  type: "entrada" | "personagem";
  image: string | null;
  icon: string | null;
  color: string;
  summary: string;
  campaignId?: string;
}

const cache = new Map<string, { at: number; data: Promise<AssetRef[]> }>();

async function load(spaceId: string): Promise<AssetRef[]> {
  const supabase = getBrowserClient();
  const [entries, chars] = await Promise.all([
    supabase.from("compendium_entries").select("id, number, name, kind, image_url, icon, color, summary").eq("space_id", spaceId),
    supabase.from("characters").select("id, number, name, kind, portrait_url, color, campaign_id, campaign:campaigns!inner(space_id)").eq("campaign.space_id", spaceId),
  ]);
  const list: AssetRef[] = [];
  for (const e of (entries.data ?? []) as Array<{ id: string; number: number; name: string; kind: string; image_url: string | null; icon: string | null; color: string; summary: string }>)
    list.push({ id: e.id, number: e.number, name: e.name, kind: e.kind, type: "entrada", image: e.image_url, icon: e.icon, color: e.color, summary: e.summary });
  for (const c of (chars.data ?? []) as unknown as Array<{ id: string; number: number | null; name: string; kind: string; portrait_url: string | null; color: string; campaign_id: string }>)
    if (c.number) list.push({ id: c.id, number: c.number, name: c.name, kind: c.kind, type: "personagem", image: c.portrait_url, icon: null, color: c.color, summary: c.kind === "pc" ? "Personagem de jogador" : "NPC", campaignId: c.campaign_id });
  return list.sort((a, b) => a.number - b.number);
}

/** Índice de números do Cenário (só o que a pessoa pode ver). Guardado por 60 s entre telas. */
export function useAssetIndex(spaceId: string | undefined) {
  const [list, setList] = useState<AssetRef[]>([]);
  useEffect(() => {
    if (!spaceId) return;
    let hit = cache.get(spaceId);
    if (!hit || Date.now() - hit.at > 60_000) {
      hit = { at: Date.now(), data: load(spaceId).catch(() => []) };
      cache.set(spaceId, hit);
    }
    let alive = true;
    void hit.data.then((d) => alive && setList(d));
    return () => {
      alive = false;
    };
  }, [spaceId]);
  return list;
}

/** Esquece o índice (depois de criar ou editar algo no compêndio). */
export const invalidateAssetIndex = (spaceId: string) => cache.delete(spaceId);
