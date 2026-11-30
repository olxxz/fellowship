"use client";

import { type DicePrefs, parseDicePrefs } from "@/lib/dice3d";
import { getBrowserClient } from "@/lib/supabase/client";
import { authEnabled } from "@/lib/supabase/config";

// Estilo de dados na conta: o editor guarda aqui (além do navegador) e a Mesa lê o estilo de quem rolou, para todo
// mundo ver os dados de cada pessoa como ela montou. O tamanho e o tempo na mesa continuam só no navegador.

let timer: ReturnType<typeof setTimeout> | undefined;

/** Guarda na conta (sem pressa: espera a pessoa parar de mexer). Sem login, não faz nada. */
export function pushDiceStyle(raw: string, campaignId?: string) {
  if (!authEnabled) return;
  clearTimeout(timer);
  timer = setTimeout(() => {
    const style = raw ? JSON.parse(raw) : null;
    const supabase = getBrowserClient();
    void (campaignId ? supabase.rpc("set_my_campaign_dice_style", { p_campaign: campaignId, p_style: style }) : supabase.rpc("set_my_dice_style", { p_style: style })).then(() => undefined);
  }, 1200);
}

/** Estilo geral guardado na conta (para trazer a outro aparelho). */
export async function fetchMyDiceStyle(): Promise<string | null> {
  if (!authEnabled) return null;
  const supabase = getBrowserClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return null;
  const { data } = await supabase.from("profiles").select("dice_style").eq("id", auth.user.id).maybeSingle<{ dice_style: unknown }>();
  return data?.dice_style ? JSON.stringify(data.dice_style) : null;
}

const cache = new Map<string, { at: number; prefs: Promise<DicePrefs | null> }>();

/** Estilo de outra pessoa (o da campanha, se ela fez um; senão o geral). Fica guardado por um minuto. */
export function remoteDiceStyle(userId: string, campaignId?: string): Promise<DicePrefs | null> {
  const key = `${userId}|${campaignId ?? ""}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < 60_000) return hit.prefs;
  const prefs = (async () => {
    if (!authEnabled) return null;
    const supabase = getBrowserClient();
    const [own, general] = await Promise.all([
      campaignId ? supabase.from("campaign_members").select("dice_style").eq("campaign_id", campaignId).eq("user_id", userId).maybeSingle<{ dice_style: unknown }>() : Promise.resolve({ data: null }),
      supabase.from("profiles").select("dice_style").eq("id", userId).maybeSingle<{ dice_style: unknown }>(),
    ]);
    const style = own.data?.dice_style ?? general.data?.dice_style;
    return style ? parseDicePrefs(JSON.stringify(style)) : null;
  })().catch(() => null);
  cache.set(key, { at: Date.now(), prefs });
  return prefs;
}
