"use client";

import type { RealtimeChannel } from "@supabase/supabase-js";
import { useEffect, useState } from "react";
import { getBrowserClient } from "@/lib/supabase/client";

export interface MesaPresent {
  userId: string;
  name: string;
  avatarUrl: string | null;
  color: string;
}

/**
 * Quem está com a Mesa aberta agora (mesmo fora da voz), pelo Presence do tempo real.
 * Com `me`, esta tela entra na lista; sem, só observa (a barra lateral).
 */
export function useMesaPresence(campaignId: string | undefined, me?: MesaPresent | null) {
  const [present, setPresent] = useState<MesaPresent[]>([]);
  const meKey = me ? `${me.userId}|${me.name}|${me.avatarUrl}|${me.color}` : "";
  useEffect(() => {
    if (!campaignId) return;
    const supabase = getBrowserClient();
    let ch: RealtimeChannel | null = null;
    let disposed = false;
    void (async () => {
      const { data } = await supabase.auth.getSession();
      if (disposed) return;
      if (data.session) await supabase.realtime.setAuth(data.session.access_token);
      ch = supabase.channel(`mesa-presenca:${campaignId}`, { config: { presence: { key: me?.userId ?? `obs-${crypto.randomUUID()}` } } });
      ch.on("presence", { event: "sync" }, () => {
        const state = ch!.presenceState<MesaPresent>();
        const seen = new Map<string, MesaPresent>();
        for (const metas of Object.values(state)) for (const m of metas) if (m.userId) seen.set(m.userId, { userId: m.userId, name: m.name, avatarUrl: m.avatarUrl, color: m.color });
        setPresent([...seen.values()]);
      }).subscribe((status) => {
        if (status === "SUBSCRIBED" && me) void ch!.track(me);
      });
    })();
    return () => {
      disposed = true;
      if (ch) void supabase.removeChannel(ch);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [campaignId, meKey]);
  return present;
}
