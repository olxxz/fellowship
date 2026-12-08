"use client";

import type { MapDrawing, MapFogOp, MapLight, MapScene, MapToken, MapTokenNotes, MapWall, TokenPreset } from "@fellowship/db";
import { toast } from "@fellowship/ui";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { useCallback, useEffect, useRef, useState } from "react";
import { getBrowserClient } from "@/lib/supabase/client";
import { joinRealtime, leaveRealtime } from "@/lib/supabase/realtime";
import type { Pt } from "@/lib/map/geometry";
import { DRAWING_COLUMNS, FOG_COLUMNS, LIGHT_COLUMNS, PRESET_COLUMNS, SCENE_COLUMNS, TOKEN_COLUMNS, WALL_COLUMNS } from "./columns";

export interface MapData {
  activeId: string | null;
  scenes: MapScene[];
  tokens: MapToken[];
  notes: Record<string, MapTokenNotes>;
  presets: TokenPreset[];
  /** Desenhos e áreas das cenas que a pessoa vê. */
  drawings: MapDrawing[];
  /** Pinceladas da névoa, em ordem (por id). */
  fog: MapFogOp[];
  /** Paredes, objetos que bloqueiam a visão e portas (vêm da importação de mapas). */
  walls: MapWall[];
  lights: MapLight[];
}

/** Régua de outra pessoa, ao vivo (só pelo canal; não fica guardada). */
export interface LiveRuler {
  userId: string;
  sceneId: string;
  points: Pt[];
  color: string;
  name: string;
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
// Ordem das pinceladas; as temporárias (id negativo, ainda sem resposta do banco) por último, na ordem em que foram feitas.
const fogKey = (id: number) => (id < 0 ? 2 ** 52 - id : id);
export const byFogOrder = (a: MapFogOp, b: MapFogOp) => fogKey(a.id) - fogKey(b.id);

// Recarregar não apaga o que esta tela acabou de fazer e o banco ainda não confirmou (ids temporários).
const isPending = (id: string | number) => (typeof id === "number" ? id < 0 : id.startsWith("tmp-"));
function mergePending(cur: MapDrawing[], fresh: MapDrawing[]) {
  const pending = cur.filter((x) => isPending(x.id));
  return pending.length ? [...fresh, ...pending] : fresh;
}
function mergePendingFog(cur: MapFogOp[], fresh: MapFogOp[]) {
  const pending = cur.filter((x) => isPending(x.id));
  return pending.length ? [...fresh, ...pending] : fresh;
}

export function useMapData(campaignId: string, initial: MapData, isMaster: boolean) {
  const [data, setData] = useState(initial);
  const [pings, setPings] = useState<Ping[]>([]);
  const [rulers, setRulers] = useState<LiveRuler[]>([]);
  // Ficha sendo arrastada: o tempo real não a puxa de volta enquanto isso.
  const dragRef = useRef<string | null>(null);
  const channelRef = useRef<RealtimeChannel | null>(null);

  const reload = useCallback(async () => {
    const supabase = getBrowserClient();
    const [c, s, t, n, p, d, f, w, l] = await Promise.all([
      supabase.from("campaigns").select("map_scene_id").eq("id", campaignId).maybeSingle(),
      supabase.from("map_scenes").select(SCENE_COLUMNS).eq("campaign_id", campaignId).order("position"),
      supabase.from("map_tokens").select(TOKEN_COLUMNS).eq("campaign_id", campaignId),
      isMaster ? supabase.from("map_token_notes").select("token_id, campaign_id, notes, hp, hp_max").eq("campaign_id", campaignId) : Promise.resolve({ data: [] }),
      isMaster ? supabase.from("token_presets").select(PRESET_COLUMNS).eq("campaign_id", campaignId).order("label") : Promise.resolve({ data: [] }),
      supabase.from("map_drawings").select(DRAWING_COLUMNS).eq("campaign_id", campaignId).order("created_at").limit(6000),
      supabase.from("map_fog").select(FOG_COLUMNS).eq("campaign_id", campaignId).order("id").limit(20000),
      supabase.from("map_walls").select(WALL_COLUMNS).eq("campaign_id", campaignId).limit(20000),
      supabase.from("map_lights").select(LIGHT_COLUMNS).eq("campaign_id", campaignId).limit(5000),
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
        // Sem as tabelas novas (migração ainda não aplicada), o resto do mapa segue funcionando.
        drawings: d.error ? cur.drawings : mergePending(cur.drawings, (d.data ?? []) as MapDrawing[]),
        fog: f.error ? cur.fog : mergePendingFog(cur.fog, (f.data ?? []) as MapFogOp[]),
        walls: w.error ? cur.walls : ((w.data ?? []) as MapWall[]),
        lights: l.error ? cur.lights : ((l.data ?? []) as MapLight[]),
      };
    });
  }, [campaignId, isMaster]);

  // Só tira o que o banco confirma que sumiu: um aviso forjado não esconde nada de ninguém.
  const confirmRemoved = useCallback(
    async (p: unknown) => {
      const { table, ids } = (p ?? {}) as { table?: unknown; ids?: unknown };
      if (table !== "map_drawings" && table !== "map_fog") return;
      if (!Array.isArray(ids) || !ids.length || ids.length > 500) return;
      const wanted = ids.filter((id): id is string | number => typeof id === "string" || (typeof id === "number" && Number.isInteger(id)));
      if (!wanted.length) return;
      const { data: rows, error } = await getBrowserClient().from(table).select("id").eq("campaign_id", campaignId).in("id", wanted);
      if (error) return;
      const alive = new Set((rows ?? []).map((r: { id: string | number }) => String(r.id)));
      const gone = new Set(wanted.map(String).filter((id) => !alive.has(id)));
      if (!gone.size) return;
      setData((d) =>
        table === "map_drawings" ? { ...d, drawings: d.drawings.filter((x) => !gone.has(x.id)) } : { ...d, fog: d.fog.filter((x) => !gone.has(String(x.id))) },
      );
    },
    [campaignId],
  );

  useEffect(() => {
    let live = false;
    let disposed = false;
    void (async () => {
      const base = await joinRealtime(`mapa:${campaignId}`, { config: { broadcast: { self: false } } });
      if (disposed) return void leaveRealtime(base);
      const ch = base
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
        .on("postgres_changes", { event: "*", schema: "public", table: "map_drawings", filter: `campaign_id=eq.${campaignId}` }, (p) => {
          if (p.eventType === "DELETE") {
            const id = (p.old as { id?: string }).id;
            return setData((d) => ({ ...d, drawings: d.drawings.filter((x) => x.id !== id) }));
          }
          const row = p.new as MapDrawing;
          setData((d) => (d.drawings.some((x) => x.id === row.id) ? d : { ...d, drawings: [...d.drawings, row] }));
        })
        .on("postgres_changes", { event: "*", schema: "public", table: "map_fog", filter: `campaign_id=eq.${campaignId}` }, (p) => {
          if (p.eventType === "DELETE") {
            const id = (p.old as { id?: number }).id;
            return setData((d) => ({ ...d, fog: d.fog.filter((x) => x.id !== id) }));
          }
          const row = p.new as MapFogOp;
          setData((d) => {
            if (d.fog.some((x) => x.id === row.id)) return d;
            // "Tudo" zera a cena (o banco apagou as anteriores; os avisos de apagado podem chegar depois).
            const base = row.shape === "tudo" ? d.fog.filter((x) => x.scene_id !== row.scene_id) : d.fog;
            return { ...d, fog: [...base, row].sort(byFogOrder) };
          });
        })
        // Portas abrindo e fechando (importar e tirar paredes avisam com "sync": são muitas linhas de uma vez).
        .on("postgres_changes", { event: "UPDATE", schema: "public", table: "map_walls", filter: `campaign_id=eq.${campaignId}` }, (p) => {
          const row = p.new as MapWall;
          setData((d) => ({ ...d, walls: d.walls.map((x) => (x.id === row.id ? row : x)) }));
        })
        .on("postgres_changes", { event: "*", schema: "public", table: "map_token_notes", filter: `campaign_id=eq.${campaignId}` }, (p) => {
          if (p.eventType === "DELETE") return;
          const row = p.new as MapTokenNotes;
          setData((d) => ({ ...d, notes: { ...d.notes, [row.token_id]: row } }));
        })
        .on("broadcast", { event: "regua" }, ({ payload }) => onRuler(payload as LiveRuler & { points: Pt[] | null }))
        .on("broadcast", { event: "sync" }, () => void reload())
        .on("broadcast", { event: "apagou" }, ({ payload }) => void confirmRemoved(payload))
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
      if (channelRef.current) void leaveRealtime(channelRef.current);
      channelRef.current = null;
    };
  }, [campaignId, reload, confirmRemoved]);

  // Réguas dos outros: somem sozinhas se a pessoa parar de mandar (fechou a aba no meio da medida).
  const rulerTimers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  function onRuler(r: LiveRuler & { points: Pt[] | null }) {
    if (!r || typeof r.userId !== "string") return;
    clearTimeout(rulerTimers.current.get(r.userId));
    if (!r.points || r.points.length < 2) {
      rulerTimers.current.delete(r.userId);
      return setRulers((all) => all.filter((x) => x.userId !== r.userId));
    }
    const clean: LiveRuler = { userId: r.userId, sceneId: String(r.sceneId), points: r.points.slice(0, 32), color: String(r.color).slice(0, 9), name: String(r.name ?? "").slice(0, 40) };
    setRulers((all) => [...all.filter((x) => x.userId !== r.userId), clean]);
    rulerTimers.current.set(
      r.userId,
      setTimeout(() => setRulers((all) => all.filter((x) => x.userId !== r.userId)), 5000),
    );
  }

  function addPing(p: Ping) {
    setPings((all) => [...all, p]);
    setTimeout(() => setPings((all) => all.filter((x) => x.id !== p.id)), 2400);
  }

  /** Avisa os outros para recarregar (cena trocada, ficha escondida…: mudanças que o tempo real não entrega a quem perdeu acesso). */
  const sync = useCallback(() => {
    void channelRef.current?.send({ type: "broadcast", event: "sync", payload: {} });
  }, []);

  /**
   * Avisa os outros do que apagou. O tempo real não entrega DELETE numa assinatura com filtro
   * (limitação do Supabase), então quem apaga conta quais ids, e quem recebe confere no banco.
   */
  const announceRemoved = useCallback((table: RemovableTable, ids: Array<string | number>) => {
    if (ids.length) void channelRef.current?.send({ type: "broadcast", event: "apagou", payload: { table, ids } });
  }, []);

  /** Mostra a minha régua para os outros (null: guardou a régua). */
  const sendRuler = useCallback((r: LiveRuler | { userId: string; points: null }) => {
    void channelRef.current?.send({ type: "broadcast", event: "regua", payload: r });
  }, []);

  const ping = useCallback((p: Omit<Ping, "id">) => {
    const full = { ...p, id: crypto.randomUUID() };
    addPing(full);
    void channelRef.current?.send({ type: "broadcast", event: "ping", payload: full });
  }, []);

  /** Chama uma RPC sem recarregar (para encadear várias e recarregar uma vez só, com `refresh`). */
  const call = useCallback(async <T = unknown>(fn: string, args: Record<string, unknown>, fail = "Não foi possível salvar.") => {
    const { data: out, error } = await getBrowserClient().rpc(fn, args);
    if (error) {
      toast.error(error.message && !/^(JWT|permission)/i.test(error.message) ? error.message : fail);
      return { error: true as const };
    }
    return { data: out as T };
  }, []);

  /** Recarrega e avisa os outros para recarregarem. */
  const refresh = useCallback(async () => {
    await reload();
    sync();
  }, [reload, sync]);

  /** Chama uma RPC; se der certo, recarrega e avisa os outros. */
  const rpc = useCallback(
    async <T = unknown>(fn: string, args: Record<string, unknown>, fail?: string) => {
      const r = await call<T>(fn, args, fail);
      if (!("error" in r)) await refresh();
      return r;
    },
    [call, refresh],
  );

  const moveLocal = useCallback((id: string, x: number, y: number) => {
    setData((d) => ({ ...d, tokens: d.tokens.map((t) => (t.id === id ? { ...t, x, y } : t)) }));
  }, []);

  /** Muda campos de uma ficha/imagem só nesta tela (enquanto arrasta ou redimensiona). */
  const setLocal = useCallback((id: string, patch: Partial<MapToken>) => {
    setData((d) => ({ ...d, tokens: d.tokens.map((t) => (t.id === id ? { ...t, ...patch } : t)) }));
  }, []);

  return { data, pings, rulers, reload, rpc, call, refresh, ping, sync, announceRemoved, sendRuler, dragRef, moveLocal, setLocal, patch: setData };
}

export type MapApi = ReturnType<typeof useMapData>;

type RemovableTable = "map_drawings" | "map_fog";
