"use client";

import type { Character, MapToken } from "@fellowship/db";
import { cx, toast } from "@fellowship/ui";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { useEffect, useRef, useState } from "react";
import { getBrowserClient } from "@/lib/supabase/client";
import styles from "./MesaMap.module.sass";

/**
 * Mapa da Mesa: a imagem do mestre, grade opcional e as fichas. O mestre arrasta qualquer ficha; o jogador, as dos
 * personagens dele. As posições chegam para todos em tempo real (com consulta de reserva se o tempo real cair).
 */
export function MesaMap({
  campaignId,
  url,
  grid,
  initialTokens,
  characters,
  meId,
  isMaster,
}: {
  campaignId: string;
  url: string;
  grid: number | null;
  initialTokens: MapToken[];
  characters: Character[];
  meId: string;
  isMaster: boolean;
}) {
  const [tokens, setTokens] = useState(initialTokens);
  const [dragging, setDragging] = useState<string | null>(null);
  const wrap = useRef<HTMLDivElement>(null);
  // Ficha sendo arrastada agora: o tempo real não a puxa de volta enquanto isso.
  const dragRef = useRef<string | null>(null);
  const byChar = new Map(characters.map((c) => [c.id, c]));

  // Tempo real (e reserva a cada 3 s enquanto ele não está ligado).
  useEffect(() => {
    const supabase = getBrowserClient();
    let live = false;
    let sub: RealtimeChannel | null = null;
    let disposed = false;
    const reload = async () => {
      const { data } = await supabase.from("map_tokens").select("id, campaign_id, character_id, label, color, x, y").eq("campaign_id", campaignId);
      if (!disposed && data) setTokens((cur) => (dragRef.current ? cur : (data as MapToken[])));
    };
    void (async () => {
      const { data } = await supabase.auth.getSession();
      if (disposed) return;
      if (data.session) await supabase.realtime.setAuth(data.session.access_token);
      sub = supabase
        .channel(`mapa:${campaignId}:${crypto.randomUUID()}`)
        .on("postgres_changes", { event: "*", schema: "public", table: "map_tokens", filter: `campaign_id=eq.${campaignId}` }, (p) => {
          if (p.eventType === "DELETE") {
            const id = (p.old as { id?: string }).id;
            setTokens((all) => all.filter((t) => t.id !== id));
            return;
          }
          const t = p.new as MapToken;
          if (dragRef.current === t.id) return;
          setTokens((all) => (all.some((x) => x.id === t.id) ? all.map((x) => (x.id === t.id ? t : x)) : [...all, t]));
        })
        .subscribe((status) => {
          live = status === "SUBSCRIBED";
          if (live) void reload();
        });
    })();
    const poll = setInterval(() => {
      if (!live && document.visibilityState === "visible") void reload();
    }, 3000);
    return () => {
      disposed = true;
      clearInterval(poll);
      if (sub) void supabase.removeChannel(sub);
    };
  }, [campaignId]);

  // Fichas novas vindas do servidor (mestre pôs, recarregou a página).
  const [lastInitial, setLastInitial] = useState(initialTokens);
  if (lastInitial !== initialTokens) {
    setLastInitial(initialTokens);
    setTokens(initialTokens);
  }

  const canMove = (t: MapToken) => isMaster || (!!t.character_id && byChar.get(t.character_id)?.owner_id === meId);

  function position(e: React.PointerEvent) {
    const r = wrap.current!.getBoundingClientRect();
    return { x: Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), y: Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)) };
  }

  async function drop(id: string, x: number, y: number) {
    const { error } = await getBrowserClient().rpc("move_map_token", { p_token: id, p_x: x, p_y: y });
    if (error) toast.error("Não foi possível mover a ficha.");
  }

  return (
    <div ref={wrap} className={styles.map} style={{ ["--grid" as string]: grid ?? 0 }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img className={styles.image} src={url} alt="Mapa da cena" draggable={false} />
      {grid && <div className={styles.grid} aria-hidden="true" />}
      {tokens.map((t) => {
        const c = t.character_id ? byChar.get(t.character_id) : undefined;
        const movable = canMove(t);
        return (
          <button
            key={t.id}
            type="button"
            className={cx(styles.token, movable && styles.movable, dragging === t.id && styles.dragging, c?.owner_id === meId && styles.mine)}
            style={{ left: `${t.x * 100}%`, top: `${t.y * 100}%`, ["--token-color" as string]: t.color, ...(c?.portrait_url ? { backgroundImage: `url("${c.portrait_url}")` } : {}) }}
            aria-label={`${t.label}${movable ? ", arraste para mover (setas também)" : ""}`}
            title={t.label}
            onPointerDown={(e) => {
              if (!movable) return;
              e.currentTarget.setPointerCapture(e.pointerId);
              dragRef.current = t.id;
              setDragging(t.id);
            }}
            onPointerMove={(e) => {
              if (dragRef.current !== t.id) return;
              const p = position(e);
              setTokens((all) => all.map((x) => (x.id === t.id ? { ...x, ...p } : x)));
            }}
            onPointerUp={(e) => {
              if (dragRef.current !== t.id) return;
              const p = position(e);
              dragRef.current = null;
              setDragging(null);
              void drop(t.id, p.x, p.y);
            }}
            onKeyDown={(e) => {
              if (!movable) return;
              const step = grid ? 1 / grid : 0.02;
              const d = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
              if (!d) return;
              e.preventDefault();
              const x = Math.min(1, Math.max(0, t.x + d[0]!));
              const y = Math.min(1, Math.max(0, t.y + d[1]!));
              setTokens((all) => all.map((k) => (k.id === t.id ? { ...k, x, y } : k)));
              void drop(t.id, x, y);
            }}
          >
            {!c?.portrait_url && <span className={styles.initial}>{t.label.charAt(0).toUpperCase()}</span>}
            <span className={styles.label}>{t.label}</span>
          </button>
        );
      })}
    </div>
  );
}
