"use client";

import { memo, useEffect, useRef, useState } from "react";
import { type LabRole, type LabState, ACTORS, actorById, LIGHT_RADIUS, MAP, sceneById } from "./data";
import { PortraitArt } from "./Portrait";
import { colorOf, lab } from "./store";
import styles from "./lab.module.sass";

// O mapa tático do protótipo, em SVG: a cripta é desenhada aqui mesmo (salas, paredes que saem do contorno,
// pilares, sarcófagos, braseiros). Por cima, a escuridão com um furo de luz em volta de cada personagem e dos
// braseiros; os monstros ficam embaixo dela, os personagens por cima. A câmera é livre (arrastar, roda do mouse)
// ou segue um token (o espectador seguindo a iniciativa), com uma transição suave.

export const CELL = 48;
const W = MAP.cols * CELL;
const H = MAP.rows * CELL;
export type MapTool = "mover" | "apontar" | "medir";

interface Cam {
  x: number;
  y: number;
  z: number;
}

interface Props {
  state: LabState;
  role: LabRole;
  /** O personagem de quem joga (o jogador só arrasta o dele). */
  me: string | null;
  tool: MapTool;
  selected: string | null;
  target: string | null;
  onSelect: (id: string | null) => void;
  /** Token que a câmera segue (com `follow`). */
  focus: string | null;
  follow: boolean;
  now: number;
}

export function LabMap({ state, role, me, tool, selected, target, onSelect, focus, follow, now }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [cam, setCam] = useState<Cam | null>(null);
  const [drag, setDrag] = useState<{ id: string; x: number; y: number } | null>(null);
  const [ruler, setRuler] = useState<{ a: { x: number; y: number }; b: { x: number; y: number } } | null>(null);
  const gesture = useRef<{ kind: "pan" | "token" | "ruler"; id?: string; sx: number; sy: number; cx: number; cy: number; moved: boolean } | null>(null);
  const scene = sceneById(state.cena);
  const tokens = state.tokens;

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => {
      const { width: w, height: h } = entry!.contentRect;
      setSize({ w, h });
      // Primeira medida: enquadra o grupo.
      setCam((c) => c ?? { x: 18 * CELL, y: 13 * CELL, z: Math.max(0.35, Math.min(1.1, Math.min(w / W, h / H) * 1.8)) });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const base = size.w ? Math.min(size.w / W, size.h / H) : 0.5;
  const followed = follow && focus ? tokens.find((t) => t.id === focus) : undefined;
  const view: Cam | null = followed ? { x: (followed.x + 0.5) * CELL, y: (followed.y + 0.5) * CELL, z: Math.max(base * 2.2, 0.9) } : cam;
  const tx = view ? size.w / 2 - view.x * view.z : 0;
  const ty = view ? size.h / 2 - view.y * view.z : 0;
  const interactive = role !== "espectador" || !follow;

  function toMap(e: { clientX: number; clientY: number }) {
    const r = box.current!.getBoundingClientRect();
    const z = view?.z ?? 1;
    return { x: (e.clientX - r.left - tx) / z, y: (e.clientY - r.top - ty) / z };
  }

  const canMove = (id: string) => role === "mestre" || (role === "jogador" && id === me);

  function onPointerDown(e: React.PointerEvent) {
    if (!interactive || !view) return;
    const tokenId = (e.target as Element).closest("[data-token]")?.getAttribute("data-token") ?? null;
    const p = toMap(e);
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
    const panning = e.button === 1 || e.shiftKey;
    if (!panning && tool === "apontar") {
      lab.ping(p.x / CELL, p.y / CELL, colorOf(role === "mestre" ? "mestre" : (me ?? "mestre")));
      return;
    }
    if (!panning && tool === "medir") {
      const snap = { x: (Math.floor(p.x / CELL) + 0.5) * CELL, y: (Math.floor(p.y / CELL) + 0.5) * CELL };
      gesture.current = { kind: "ruler", sx: e.clientX, sy: e.clientY, cx: 0, cy: 0, moved: false };
      setRuler({ a: snap, b: snap });
      return;
    }
    if (!panning && tokenId) {
      gesture.current = { kind: "token", id: tokenId, sx: e.clientX, sy: e.clientY, cx: p.x, cy: p.y, moved: false };
      return;
    }
    gesture.current = { kind: "pan", sx: e.clientX, sy: e.clientY, cx: view.x, cy: view.y, moved: false };
  }

  function onPointerMove(e: React.PointerEvent) {
    const g = gesture.current;
    if (!g || !view) return;
    const dx = e.clientX - g.sx;
    const dy = e.clientY - g.sy;
    if (!g.moved && Math.hypot(dx, dy) < 4) return;
    g.moved = true;
    if (g.kind === "pan") setCam({ x: g.cx - dx / view.z, y: g.cy - dy / view.z, z: view.z });
    else if (g.kind === "ruler") {
      const p = toMap(e);
      setRuler((r) => r && { a: r.a, b: { x: (Math.floor(p.x / CELL) + 0.5) * CELL, y: (Math.floor(p.y / CELL) + 0.5) * CELL } });
    } else if (g.kind === "token" && g.id && canMove(g.id)) {
      const p = toMap(e);
      setDrag({ id: g.id, x: p.x / CELL - 0.5, y: p.y / CELL - 0.5 });
    }
  }

  function onPointerUp() {
    const g = gesture.current;
    gesture.current = null;
    if (!g) return;
    if (g.kind === "ruler") return setRuler(null);
    if (g.kind === "token" && g.id) {
      if (!g.moved) return onSelect(g.id);
      if (drag) lab.move(drag.id, clamp(Math.round(drag.x), 0, MAP.cols - 1), clamp(Math.round(drag.y), 0, MAP.rows - 1));
      setDrag(null);
      return;
    }
    if (!g.moved) onSelect(null);
  }

  function onWheel(e: React.WheelEvent) {
    if (!interactive || !view) return;
    const r = box.current!.getBoundingClientRect();
    const z = clamp(view.z * Math.exp(-e.deltaY * 0.0015), base * 0.8, 2.4);
    // Mantém o ponto sob o mouse no lugar.
    const mx = e.clientX - r.left;
    const my = e.clientY - r.top;
    const px = (mx - tx) / view.z;
    const py = (my - ty) / view.z;
    setCam({ x: px - (mx - size.w / 2) / z, y: py - (my - size.h / 2) / z, z });
  }

  const pos = (id: string) => (drag?.id === id ? drag : tokens.find((t) => t.id === id));
  const active = state.combate.ativo ? state.combate.ordem[state.combate.vez] : null;
  const lit = tokens.filter((t) => actorById(t.id)?.tipo === "pc" && (state.vida[t.id] ?? 1) > 0);
  const dark = scene.escuro ? (role === "mestre" ? 0.5 : 0.94) : 0;
  const ping = state.ping && now - state.ping.at < 2600 ? state.ping : null;
  const dist = ruler ? Math.max(Math.abs(ruler.b.x - ruler.a.x), Math.abs(ruler.b.y - ruler.a.y)) / CELL : 0;

  const tokenEl = (id: string) => {
    const a = actorById(id);
    const t = pos(id);
    if (!a || !t) return null;
    const hp = state.vida[id] ?? a.pvMax;
    const down = hp <= 0;
    const showBar = a.tipo === "pc" || role === "mestre";
    const cx = (t.x + 0.5) * CELL;
    const cy = (t.y + 0.5) * CELL;
    const r = CELL * 0.42;
    return (
      <g key={id} data-token={id} className={styles.mapToken} data-down={down || undefined} data-drag={drag?.id === id || undefined} style={{ cursor: canMove(id) && interactive ? "grab" : "pointer" }}>
        {active === id && <circle cx={cx} cy={cy} r={r + 9} className={styles.turnRing} />}
        {(selected === id || target === id) && <circle cx={cx} cy={cy} r={r + 5} fill="none" stroke={target === id ? "#e05a5a" : "#f4efe6"} strokeWidth="3" strokeDasharray={target === id ? "6 4" : undefined} />}
        <circle cx={cx + 3} cy={cy + 5} r={r} fill="rgba(0,0,0,.45)" />
        <clipPath id={`clip-${id}`}>
          <circle cx={cx} cy={cy} r={r} />
        </clipPath>
        <g clipPath={`url(#clip-${id})`}>
          <g transform={`translate(${cx - r} ${cy - r}) scale(${(r * 2) / 100})`}>
            <PortraitArt p={a.retrato} />
          </g>
        </g>
        <circle cx={cx} cy={cy} r={r} fill="none" stroke={a.hex} strokeWidth="4" />
        {showBar && (
          <g>
            <rect x={cx - r} y={cy + r + 4} width={r * 2} height="6" rx="3" fill="rgba(0,0,0,.7)" />
            <rect x={cx - r} y={cy + r + 4} width={(r * 2 * hp) / a.pvMax} height="6" rx="3" fill={hp / a.pvMax > 0.5 ? "#4fbf7f" : hp / a.pvMax > 0.25 ? "#e8b86a" : "#e05a5a"} />
          </g>
        )}
        {down && <path d={`M${cx - 12} ${cy - 12} L${cx + 12} ${cy + 12} M${cx + 12} ${cy - 12} L${cx - 12} ${cy + 12}`} stroke="#e05a5a" strokeWidth="5" strokeLinecap="round" />}
      </g>
    );
  };

  return (
    <div
      ref={box}
      className={styles.map}
      data-tool={interactive ? tool : "ver"}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onWheel={onWheel}
      onContextMenu={(e) => e.preventDefault()}
    >
      {view && (
        <svg width={size.w} height={size.h} className={styles.mapSvg}>
          <g className={styles.camera} data-follow={followed ? "" : undefined} style={{ transform: `translate(${tx}px, ${ty}px) scale(${view.z})` }}>
            <Dungeon />
            {ACTORS.filter((a) => a.tipo === "monstro").map((a) => tokenEl(a.id))}
            {dark > 0 && (
              <g pointerEvents="none">
                <mask id="lab-light">
                  <rect x={-W} y={-H} width={W * 3} height={H * 3} fill="#fff" />
                  {lit.map((t) => {
                    const p = pos(t.id)!;
                    return <circle key={t.id} cx={(p.x + 0.5) * CELL} cy={(p.y + 0.5) * CELL} r={LIGHT_RADIUS * CELL} fill="url(#lab-hole)" />;
                  })}
                  {MAP.braziers.map((b, i) => (
                    <circle key={i} cx={b.x * CELL} cy={b.y * CELL} r={2.6 * CELL} fill="url(#lab-hole)" className={styles.flicker} />
                  ))}
                </mask>
                <rect x={-W} y={-H} width={W * 3} height={H * 3} fill="#05060a" opacity={dark} mask="url(#lab-light)" />
                {lit.map((t) => {
                  const p = pos(t.id)!;
                  return <circle key={t.id} cx={(p.x + 0.5) * CELL} cy={(p.y + 0.5) * CELL} r={LIGHT_RADIUS * CELL} fill="url(#lab-warm)" />;
                })}
              </g>
            )}
            {ACTORS.filter((a) => a.tipo === "pc").map((a) => tokenEl(a.id))}
            {ping && (
              <g pointerEvents="none" key={ping.at} className={styles.ping}>
                <circle cx={ping.x * CELL} cy={ping.y * CELL} r={CELL * 0.9} fill="none" stroke={ping.cor} strokeWidth="5" />
                <circle cx={ping.x * CELL} cy={ping.y * CELL} r={CELL * 0.25} fill={ping.cor} />
              </g>
            )}
            {ruler && dist > 0 && (
              <g pointerEvents="none">
                <line x1={ruler.a.x} y1={ruler.a.y} x2={ruler.b.x} y2={ruler.b.y} stroke="#f4efe6" strokeWidth={4 / (view.z || 1)} strokeDasharray="10 8" />
                <text x={ruler.b.x + 14} y={ruler.b.y - 14} className={styles.rulerText} style={{ fontSize: 22 / (view.z || 1) }}>
                  {dist} {dist === 1 ? "quadrado" : "quadrados"} · {(dist * 1.5).toLocaleString("pt-BR")} m
                </text>
              </g>
            )}
          </g>
        </svg>
      )}
    </div>
  );
}

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

const rect = (r: { x: number; y: number; w: number; h: number }) => `M${r.x * CELL} ${r.y * CELL}h${r.w * CELL}v${r.h * CELL}h${-r.w * CELL}Z`;
const ROOMS = MAP.rooms.map(rect).join("");

/** O desenho fixo da cripta (não muda: fica memorizado para arrastar e dar zoom sem redesenhar). */
const Dungeon = memo(function Dungeon() {
  return (
    <g>
      <defs>
        <pattern id="lab-floor" width={CELL * 2} height={CELL * 2} patternUnits="userSpaceOnUse">
          <rect width={CELL * 2} height={CELL * 2} fill="#3d382e" />
          <rect x="2" y="2" width={CELL * 1.2 - 4} height={CELL - 4} rx="3" fill="#4a4436" />
          <rect x={CELL * 1.2 + 2} y="2" width={CELL * 0.8 - 4} height={CELL - 4} rx="3" fill="#453f33" />
          <rect x="2" y={CELL + 2} width={CELL * 0.7 - 4} height={CELL - 4} rx="3" fill="#433d31" />
          <rect x={CELL * 0.7 + 2} y={CELL + 2} width={CELL * 1.3 - 4} height={CELL - 4} rx="3" fill="#4d4739" />
        </pattern>
        <pattern id="lab-grid" width={CELL} height={CELL} patternUnits="userSpaceOnUse">
          <path d={`M${CELL} 0H0V${CELL}`} fill="none" stroke="rgba(0,0,0,.35)" strokeWidth="1.5" />
        </pattern>
        <pattern id="lab-rock" width="64" height="64" patternUnits="userSpaceOnUse">
          <rect width="64" height="64" fill="#14120e" />
          <circle cx="12" cy="18" r="6" fill="#1a1813" />
          <circle cx="44" cy="40" r="9" fill="#181610" />
          <circle cx="52" cy="10" r="4" fill="#1b1914" />
        </pattern>
        <radialGradient id="lab-hole">
          <stop offset="0" stopColor="#000" />
          <stop offset=".55" stopColor="#000" />
          <stop offset="1" stopColor="#fff" />
        </radialGradient>
        <radialGradient id="lab-warm">
          <stop offset="0" stopColor="#ffb85c" stopOpacity=".16" />
          <stop offset="1" stopColor="#ffb85c" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="lab-fire">
          <stop offset="0" stopColor="#ffd27a" />
          <stop offset=".4" stopColor="#f2994a" stopOpacity=".7" />
          <stop offset="1" stopColor="#f2994a" stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect x={-W} y={-H} width={W * 3} height={H * 3} fill="url(#lab-rock)" />
      <path d={ROOMS} fill="none" stroke="#080705" strokeWidth="30" strokeLinejoin="round" />
      <path d={ROOMS} fill="none" stroke="#5a5244" strokeWidth="18" strokeLinejoin="round" />
      <path d={ROOMS} fill="url(#lab-floor)" />
      <path d={ROOMS} fill="url(#lab-grid)" />
      <ellipse cx={20.5 * CELL} cy={12.5 * CELL} rx={CELL * 1.6} ry={CELL * 0.8} fill="#22303a" opacity=".55" />
      <ellipse cx={5.5 * CELL} cy={15.4 * CELL} rx={CELL} ry={CELL * 0.45} fill="#22303a" opacity=".5" />
      {MAP.pillars.map((p, i) => (
        <g key={i}>
          <circle cx={p.x * CELL + 6} cy={p.y * CELL + 8} r={CELL * 0.48} fill="rgba(0,0,0,.45)" />
          <circle cx={p.x * CELL} cy={p.y * CELL} r={CELL * 0.48} fill="#6b6455" />
          <circle cx={p.x * CELL - 5} cy={p.y * CELL - 5} r={CELL * 0.3} fill="#7d7564" />
        </g>
      ))}
      {MAP.sarcophagi.map((s, i) => (
        <g key={i}>
          <rect x={s.x * CELL + 6} y={s.y * CELL + 8} width={s.w * CELL} height={s.h * CELL} rx="8" fill="rgba(0,0,0,.45)" />
          <rect x={s.x * CELL} y={s.y * CELL} width={s.w * CELL} height={s.h * CELL} rx="8" fill="#5f594b" />
          <rect x={s.x * CELL + 8} y={s.y * CELL + 8} width={s.w * CELL - 16} height={s.h * CELL - 16} rx="6" fill="#6f6857" />
          <path d={`M${(s.x + s.w / 2) * CELL} ${s.y * CELL + 14}v${s.h * CELL - 28}M${s.x * CELL + 22} ${(s.y + 0.7) * CELL}h${s.w * CELL - 44}`} stroke="#4c4639" strokeWidth="4" />
        </g>
      ))}
      <g>
        <rect x={MAP.altar.x * CELL + 6} y={MAP.altar.y * CELL + 8} width={MAP.altar.w * CELL} height={MAP.altar.h * CELL} rx="6" fill="rgba(0,0,0,.45)" />
        <rect x={MAP.altar.x * CELL} y={MAP.altar.y * CELL} width={MAP.altar.w * CELL} height={MAP.altar.h * CELL} rx="6" fill="#7a6a50" />
        <rect x={MAP.altar.x * CELL + 14} y={MAP.altar.y * CELL} width={MAP.altar.w * CELL - 28} height={MAP.altar.h * CELL} fill="#7a2a2e" />
        <circle cx={(MAP.altar.x + MAP.altar.w / 2) * CELL} cy={(MAP.altar.y + 0.6) * CELL} r="8" fill="#d4a24c" />
      </g>
      {MAP.braziers.map((b, i) => (
        <g key={i}>
          <circle cx={b.x * CELL} cy={b.y * CELL} r={CELL * 1.4} fill="url(#lab-fire)" opacity=".45" className={styles.flicker} />
          <circle cx={b.x * CELL} cy={b.y * CELL} r={CELL * 0.32} fill="#2b2620" stroke="#8a7a60" strokeWidth="4" />
          <circle cx={b.x * CELL} cy={b.y * CELL} r={CELL * 0.2} fill="#ffb347" className={styles.flicker} />
        </g>
      ))}
      {MAP.doors.map((d, i) => (
        <rect
          key={i}
          x={d.x * CELL - (d.v ? 7 : CELL * 0.45)}
          y={d.y * CELL - (d.v ? CELL * 0.45 : 7)}
          width={d.v ? 14 : CELL * 0.9}
          height={d.v ? CELL * 0.9 : 14}
          rx="3"
          fill="#8a5a2b"
          stroke="#3a2412"
          strokeWidth="3"
        />
      ))}
      <g fill="#cfc6b0" opacity=".55">
        <path d={`M${23 * CELL} ${25.6 * CELL} l26 -6 l3 5 l-26 6 Z`} />
        <circle cx={27.2 * CELL} cy={22 * CELL - 4} r="7" />
      </g>
    </g>
  );
});
