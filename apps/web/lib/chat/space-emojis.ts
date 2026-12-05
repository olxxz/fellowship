"use client";

import type { SpaceEmoji } from "@fellowship/db";
import { useEffect, useSyncExternalStore } from "react";
import { getBrowserClient } from "@/lib/supabase/client";

/** `:nome:` sozinho (reação) e a forma do nome. */
export const EMOJI_NAME = /^:([a-z0-9_]{2,32}):$/;

/**
 * Emojis do Cenário, lidos uma vez por Cenário e divididos entre todas as mensagens da tela.
 * `refreshSpaceEmojis` relê (depois de pôr ou tirar um emoji nas configurações).
 */
const cache = new Map<string, SpaceEmoji[]>();
const loading = new Set<string>();
const listeners = new Set<() => void>();
const EMPTY: SpaceEmoji[] = [];

function notify() {
  for (const fn of listeners) fn();
}

async function load(spaceId: string) {
  if (loading.has(spaceId)) return;
  loading.add(spaceId);
  const { data, error } = await getBrowserClient().from("space_emojis").select("id, space_id, name, url").eq("space_id", spaceId).order("name");
  loading.delete(spaceId);
  // Sem a tabela (migração chegando) ou sem acesso: fica sem emojis próprios, e não tenta de novo nesta visita.
  cache.set(spaceId, error ? EMPTY : ((data ?? []) as SpaceEmoji[]));
  notify();
}

export function refreshSpaceEmojis(spaceId: string) {
  cache.delete(spaceId);
  void load(spaceId);
}

export function useSpaceEmojis(spaceId: string | undefined): SpaceEmoji[] {
  const list = useSyncExternalStore(
    (fn) => {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    () => (spaceId ? (cache.get(spaceId) ?? EMPTY) : EMPTY),
    () => EMPTY,
  );
  useEffect(() => {
    if (spaceId && !cache.has(spaceId)) void load(spaceId);
  }, [spaceId]);
  return list;
}
