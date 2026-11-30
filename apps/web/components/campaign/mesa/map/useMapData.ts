"use client";

import type { MapScene, MapToken, MapTokenNotes, TokenPreset } from "@fellowship/db";
import { toast } from "@fellowship/ui";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { useCallback, useEffect, useRef, useState } from "react";
import { getBrowserClient } from "@/lib/supabase/client";
import { PRESET_COLUMNS, SCENE_COLUMNS, TOKEN_COLUMNS } from "./columns";

export interface MapData {
  activeId: string | null;
  scenes: MapScene[];
  tokens: MapToken[];
  notes: Record<string, MapTokenNotes>;
  presets: TokenPreset[];
}

export interface Ping {
  id: string;
  x: number;
  y: number;
  color: string;
  sceneId: string;
}

/**
 * Dados do mapa no navegador: cenas, fichas, notas e biblioteca, com tempo real (o banco só manda o que a
 * pessoa pode ver) e um canal de avisos ("sync" para recarregar tudo, "ping" para chamar atenção num ponto).
 * Se o tempo real cair, recarrega a cada 3 s.
 */
export function useMapData(campaignId: string, initial: MapData, isMaster: boolean) {
  const [data, setData] = useState(initial);
  const [pings, setPings] = useState<Ping[]>([]);
  // Ficha sendo arrastada: o tempo real não a puxa de volta enquanto isso.
  const dragRef = useRef<string | null>(null);
  const channelRef = useRef<RealtimeChannel | null>(null);

  const reload = useCallback(async () => {
    const supabase = getBrowserClient();
    const [c, s, t, n, p] = await Promise.all([
      supabase.from("campaigns").select("map_scene_id").eq("id", campaignId).maybeSingle(),
      supabase.from("map_scenes").select(SCENE_COLUMNS).eq("campaign_id", campaignId).order("position"),
      supabase.from("map_tokens").select(TOKEN_COLUMNS).eq("campaign_id", campaignId),
      isMaster ? supabase.from("map_token_notes").select("token_id, campaign_id, notes, hp, hp_max").eq("campaign_id", campaignId) : Promise.resolve({ data: [] }),
      isMaster ? supabase.from("token_presets").select(PRESET_COLUMNS).eq("campaign_id", campaignId).order("label") : Promise.resolve({ data: [] }),
    ]);
    if (s.error || t.error) return;
    setData((cur) => {
      const tokens = (t.data ?? []) as MapToken[];
      const dragging = dragRef.current;
      return {
        activeId: (c.data as { map_scene_id: string | null } | null)?.map_scene_id ?? null,
        scenes: (s.data ?? []) as MapScene[],
        tokens: dragging ? tokens.map((x) => (x.id === dragging ? (cur.tokens.find((k) => k.id === dragging) ?? x) : x)) : tokens,
        notes: Object.fromEntries(((n.data ?? []) as MapTokenNotes[]).map((x) => [x.token_id, x])),
        presets: (p.data ?? []) as TokenPreset[],
      };
    });
  }, [campaignId, isMaster]);

  useEffect(() => {
    const supabase = getBrowserClient();
    let live = false;
    let disposed = false;
    void (async () => {
      const { data: auth } = await supabase.auth.getSession();
      if (disposed) return;
      if (auth.session) await supabase.realtime.setAuth(auth.session.access_token);
      const ch = supabase
        .channel(`mapa:${campaignId}`, { config: { broadcast: { self: false } } })
        .on("postgres_changes", { event: "*", schema: "public", table: "map_tokens", filter: `campaign_id=eq.${campaignId}` }, (p) => {
          if (p.eventType === "DELETE") {
            const id = (p.old as { id?: string }).id;
            return setData((d) => ({ ...d, tokens: d.tokens.filter((t) => t.id !== id) }));
          }
          const t = p.new as MapToken;
          if (dragRef.current === t.id) return;
          setData((d) => ({ ...d, tokens: d.tokens.some((x) => x.id === t.id) ? d.tokens.map((x) => (x.id === t.id ? t : x)) : [...d.tokens, t] }));
        })
        .on("postgres_changes", { event: "*", schema: "public", table: "map_scenes", filter: `campaign_id=eq.${campaignId}` }, () => void reload())
        .on("broadcast", { event: "sync" }, () => void reload())
        .on("broadcast", { event: "ping" }, ({ payload }) => addPing(payload as Ping))
        .subscribe((status) => {
          live = status === "SUBSCRIBED";
          if (live) void reload();
        });
      channelRef.current = ch;
    })();
    const poll = setInterval(() => {
      if (!live && document.visibilityState === "visible") void reload();
    }, 3000);
    return () => {
      disposed = true;
      clearInterval(poll);
      if (channelRef.current) void supabase.removeChannel(channelRef.current);
      channelRef.current = null;
    };
  }, [campaignId, reload]);

  function addPing(p: Ping) {
    setPings((all) => [...all, p]);
    setTimeout(() => setPings((all) => all.filter((x) => x.id !== p.id)), 2400);
  }

  /** Avisa os outros para recarregar (cena trocada, ficha escondida…: mudanças que o tempo real não entrega a quem perdeu acesso). */
  const sync = useCallback(() => {
    void channelRef.current?.send({ type: "broadcast", event: "sync", payload: {} });
  }, []);

  const ping = useCallback((p: Omit<Ping, "id">) => {
    const full = { ...p, id: crypto.randomUUID() };
    addPing(full);
    void channelRef.current?.send({ type: "broadcast", event: "ping", payload: full });
  }, []);

  /** Chama uma RPC; se der certo, recarrega e avisa os outros. */
  const rpc = useCallback(
    async <T = unknown>(fn: string, args: Record<string, unknown>, fail = "Não foi possível salvar.") => {
      const { data: out, error } = await getBrowserClient().rpc(fn, args);
      if (error) {
        toast.error(error.message && !/^(JWT|permission)/i.test(error.message) ? error.message : fail);
        return { error: true as const };
      }
      await reload();
      sync();
      return { data: out as T };
    },
    [reload, sync],
  );

  const moveLocal = useCallback((id: string, x: number, y: number) => {
    setData((d) => ({ ...d, tokens: d.tokens.map((t) => (t.id === id ? { ...t, x, y } : t)) }));
  }, []);

  /** Muda campos de uma ficha/imagem só nesta tela (enquanto arrasta ou redimensiona). */
  const setLocal = useCallback((id: string, patch: Partial<MapToken>) => {
    setData((d) => ({ ...d, tokens: d.tokens.map((t) => (t.id === id ? { ...t, ...patch } : t)) }));
  }, []);

  return { data, pings, reload, rpc, ping, sync, dragRef, moveLocal, setLocal };
}

export type MapApi = ReturnType<typeof useMapData>;
