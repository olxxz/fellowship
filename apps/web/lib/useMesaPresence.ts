"use client";

import type { RealtimeChannel } from "@supabase/supabase-js";
import { useCallback, useEffect, useSyncExternalStore } from "react";
import { joinRealtime, leaveRealtime } from "@/lib/supabase/realtime";

export interface MesaPresent {
  userId: string;
  name: string;
  avatarUrl: string | null;
  color: string;
}

/**
 * Um canal de presença por campanha nesta aba, dividido entre quem usa o hook.
 * O supabase-js devolve o mesmo canal para o mesmo tópico: dois hooks abrindo
 * `mesa-presenca:<id>` (a barra lateral e a Mesa) quebravam com "cannot add presence
 * callbacks after subscribe()", e o primeiro a sair derrubava o canal do outro.
 */
interface Shared {
  /** Telas desta aba que leem a lista (avisadas a cada mudança). */
  listeners: Set<() => void>;
  /** Quem desta aba está na Mesa: o último `me` registrado vale. */
  selves: Map<symbol, MesaPresent>;
  present: MesaPresent[];
  channel: RealtimeChannel | null;
  subscribed: boolean;
  refs: number;
  closed: boolean;
}

const shared = new Map<string, Shared>();
const EMPTY: MesaPresent[] = [];

function syncTrack(s: Shared) {
  if (!s.channel || !s.subscribed) return;
  const me = [...s.selves.values()].at(-1);
  void (me ? s.channel.track(me) : s.channel.untrack());
}

/** Pega (ou abre) o canal da campanha; devolve como largar. O último a largar fecha o canal. */
function acquire(campaignId: string): [Shared, () => void] {
  let s = shared.get(campaignId);
  if (!s) {
    const fresh: Shared = { listeners: new Set(), selves: new Map(), present: EMPTY, channel: null, subscribed: false, refs: 0, closed: false };
    shared.set(campaignId, fresh);
    s = fresh;
    void (async () => {
      // Chave por aba: a lista junta por usuário, então duas abas da mesma pessoa contam uma vez.
      const ch = await joinRealtime(`mesa-presenca:${campaignId}`, { config: { presence: { key: `aba-${crypto.randomUUID()}` } } });
      if (fresh.closed) return void leaveRealtime(ch);
      fresh.channel = ch;
      ch.on("presence", { event: "sync" }, () => {
        const seen = new Map<string, MesaPresent>();
        for (const metas of Object.values(ch.presenceState<MesaPresent>()))
          for (const m of metas) if (m.userId) seen.set(m.userId, { userId: m.userId, name: m.name, avatarUrl: m.avatarUrl, color: m.color });
        fresh.present = [...seen.values()];
        for (const notify of fresh.listeners) notify();
      }).subscribe((status) => {
        fresh.subscribed = status === "SUBSCRIBED";
        if (fresh.subscribed) syncTrack(fresh);
      });
    })();
  }
  const got = s;
  got.refs++;
  let released = false;
  return [
    got,
    () => {
      if (released) return;
      released = true;
      if (--got.refs > 0) return;
      got.closed = true;
      shared.delete(campaignId);
      if (got.channel) void leaveRealtime(got.channel);
    },
  ];
}

/**
 * Quem está com a Mesa aberta agora (mesmo fora da voz), pelo Presence do tempo real.
 * Com `me`, esta tela entra na lista; sem, só observa (a barra lateral).
 */
export function useMesaPresence(campaignId: string | undefined, me?: MesaPresent | null) {
  const subscribe = useCallback(
    (notify: () => void) => {
      if (!campaignId) return () => {};
      const [s, release] = acquire(campaignId);
      s.listeners.add(notify);
      notify();
      return () => {
        s.listeners.delete(notify);
        release();
      };
    },
    [campaignId],
  );
  const present = useSyncExternalStore(
    subscribe,
    () => (campaignId ? (shared.get(campaignId)?.present ?? EMPTY) : EMPTY),
    () => EMPTY,
  );

  const meKey = me ? `${me.userId}|${me.name}|${me.avatarUrl}|${me.color}` : "";
  useEffect(() => {
    if (!campaignId || !me) return;
    const [s, release] = acquire(campaignId);
    const token = Symbol("mesa-presenca");
    s.selves.set(token, { userId: me.userId, name: me.name, avatarUrl: me.avatarUrl, color: me.color });
    syncTrack(s);
    return () => {
      s.selves.delete(token);
      syncTrack(s);
      release();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `me` muda de identidade a cada render; meKey resume o que importa
  }, [campaignId, meKey]);
  return present;
}
