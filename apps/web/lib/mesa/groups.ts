"use client";

import { useEffect, useState } from "react";
import { getBrowserClient } from "@/lib/supabase/client";
import { expandGroups, type TargetGroup } from "./commands";

/**
 * Grupos e facções do Cenário com os personagens de cada um (para &Grupo nos comandos). Só o que a pessoa vê.
 * Sem as tabelas (migração chegando), sem grupos.
 */
export function useSpaceGroups(spaceId: string): TargetGroup[] {
  const [groups, setGroups] = useState<TargetGroup[]>([]);
  useEffect(() => {
    let alive = true;
    const supabase = getBrowserClient();
    void Promise.all([
      supabase.from("compendium_entries").select("id, name").eq("space_id", spaceId).in("kind", ["grupo", "faccao"]),
      supabase.from("entry_members").select("entry_id, character_id, member_entry_id").eq("space_id", spaceId),
    ]).then(([entries, rows]) => {
      if (!alive || entries.error || rows.error) return;
      setGroups(expandGroups((entries.data ?? []) as Array<{ id: string; name: string }>, (rows.data ?? []) as Array<{ entry_id: string; character_id: string | null; member_entry_id: string | null }>));
    });
    return () => {
      alive = false;
    };
  }, [spaceId]);
  return groups;
}
