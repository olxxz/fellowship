"use client";

import type { MapDiagonal, MapDrawing, MapDrawingKind, MapFogOp, MapScene } from "@fellowship/db";
import { Button, IconButton, Popover, cx, toast, type IconName } from "@fellowship/ui";
import { useCallback, useEffect, useRef, useState } from "react";
import { isTyping, useHotkey } from "@/lib/hotkeys";
import { areaLabel, areaSize, cellCenter, distance, drawingHit, formatDistance, pathDistance, simplify, snap, type Pt } from "@/lib/map/geometry";
import { getBrowserClient } from "@/lib/supabase/client";
import type { MapLayer, Preview, RulerDraw } from "./MapLayer";
import { byFogOrder, type MapApi } from "./useMapData";
import styles from "./MapBoard.module.sass";

export type MapTool = "mover" | "regua" | "desenho" | "area" | "borracha" | "nevoa";
export type AreaKind = Exclude<MapDrawingKind, "traco">;

export interface ToolOptions {
  color: string | null;
  width: number;
  area: AreaKind;
  /** Mestre: o desenho só ele vê. */
  secret: boolean;
  fogMode: MapFogOp["mode"];
  fogShape: "pincel" | "retangulo";
  /** Raio do pincel da névoa, em quadrados. */
  fogRadius: number;
}

export const DRAW_COLORS = ["#e8e4dc", "#e05a5a", "#e8a33b", "#e3d04d", "#5bbf6a", "#4aa3df", "#9a7fd1", "#1b1b1f"];
const COLOR_NAMES: Record<string, string> = {
  "#e8e4dc": "Branco",
  "#e05a5a": "Vermelho",
  "#e8a33b": "Laranja",
  "#e3d04d": "Amarelo",
  "#5bbf6a": "Verde",
  "#4aa3df": "Azul",
  "#9a7fd1": "Roxo",
  "#1b1b1f": "Preto",
};
const WIDTHS = [
  { w: 0.04, nome: "Fino" },
  { w: 0.08, nome: "Médio" },
  { w: 0.16, nome: "Grosso" },
];
const AREAS: Array<{ id: AreaKind; nome: string }> = [
  { id: "circulo", nome: "Círculo" },
  { id: "cone", nome: "Cone" },
  { id: "linha", nome: "Linha" },
  { id: "quadrado", nome: "Quadrado" },
];
const FOG_SIZES = [
  { r: 0.5, nome: "P" },
  { r: 1.5, nome: "M" },
  { r: 3, nome: "G" },
];
const DIAGONALS: Array<{ id: MapDiagonal; nome: string }> = [
  { id: "igual", nome: "Cada diagonal vale 1" },
  { id: "alternada", nome: "Diagonais alternam 1 e 2" },
  { id: "real", nome: "Distância real" },
];
/** Largura da área em linha, em quadrados (1,5 m / 5 ft). */
const LINE_AREA_WIDTH = 1;
/** Raio da borracha em pixels da tela. */
const ERASER_PX = 12;

const TOOL_LIST: Array<{ id: MapTool; icon: IconName; label: string; key: string; master?: boolean; draw?: boolean }> = [
  { id: "mover", icon: "pointer", label: "Mover e selecionar", key: "v" },
  { id: "regua", icon: "ruler", label: "Régua", key: "r" },
  { id: "desenho", icon: "pencil", label: "Desenhar", key: "p", draw: true },
  { id: "area", icon: "area", label: "Área de efeito", key: "a", draw: true },
  { id: "borracha", icon: "eraser", label: "Borracha", key: "e", draw: true },
  { id: "nevoa", icon: "fog", label: "Névoa de guerra", key: "o", master: true },
];

const TOOL_KEYS = TOOL_LIST.map((t) => t.key);

const fmtNumber = (n: number) => n.toLocaleString("pt-BR", { maximumFractionDigits: 2 });

type Gesture =
  | { tool: "regua"; points: Pt[] }
  | { tool: "desenho"; points: Pt[] }
  | { tool: "area"; a: Pt; b: Pt }
  | { tool: "borracha"; last: Pt; erased: MapDrawing[] }
  | { tool: "nevoa"; op: MapFogOp };

/**
 * Ferramentas do mapa: régua (todos), desenho, áreas e borracha (quem joga) e névoa (mestre). O mapa entrega os
 * toques (já convertidos para quadrados) e a camada PixiJS; aqui ficam o estado, os gestos e a gravação no banco
 * (otimista: aparece na hora, e some de volta se o banco recusar).
 */
export function useMapTools({
  api,
  scene,
  isMaster,
  canDraw,
  meId,
  myName,
  myColor,
  snapToGrid,
  zoom,
  layer,
  tokenCenter,
}: {
  api: MapApi;
  scene: MapScene;
  isMaster: boolean;
  canDraw: boolean;
  meId: string;
  myName: string;
  myColor: string;
  snapToGrid: boolean;
  /** Zoom atual (lido na hora: a vista não passa pelo React). */
  zoom: () => number;
  layer: MapLayer | null;
  /** Centro de um token (a régua começa nele). */
  tokenCenter: (id: string) => Pt | null;
}) {
  const [tool, setToolState] = useState<MapTool>("mover");
  const [opts, setOpts] = useState<ToolOptions>({ color: null, width: 0.08, area: "circulo", secret: false, fogMode: "revelar", fogShape: "pincel", fogRadius: 1.5 });
  const gesture = useRef<Gesture | null>(null);
  const myRuler = useRef<Pt[] | null>(null);
  const preview = useRef<Preview>(null);
  const rulerClear = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const lastSent = useRef(0);
  const undoStack = useRef<string[]>([]);
  const tempFog = useRef(0);
  const color = opts.color ?? myColor;
  const live = useRef({ api, scene, isMaster, meId, myName, color, opts, snapToGrid, layer });
  useEffect(() => {
    live.current = { api, scene, isMaster, meId, myName, color, opts, snapToGrid, layer };
  });

  const allowed = useCallback((t: MapTool) => {
    const def = TOOL_LIST.find((x) => x.id === t)!;
    return (!def.master || isMaster) && (!def.draw || canDraw);
  }, [isMaster, canDraw]);

  const setTool = useCallback(
    (t: MapTool) => {
      if (!allowed(t)) return;
      gesture.current = null;
      preview.current = null;
      setToolState(t);
    },
    [allowed],
  );

  // Desenha as réguas (a minha e as dos outros nesta cena) e a prévia na camada.
  const pushOverlay = useCallback(() => {
    const { api, scene, layer, color } = live.current;
    if (!layer) return;
    const label = (pts: Pt[]) => formatDistance(pathDistance(pts, scene.diagonal), scene.square_size, scene.square_unit);
    const rulers: RulerDraw[] = api.rulers.filter((r) => r.sceneId === scene.id).map((r) => ({ id: r.userId, points: r.points, color: r.color, label: `${r.name}: ${label(r.points)}` }));
    if (myRuler.current) rulers.push({ id: "eu", points: myRuler.current, color, label: label(myRuler.current) });
    layer.setOverlay(rulers, preview.current);
    layer.render();
  }, []);

  useEffect(() => {
    pushOverlay();
  }, [api.rulers, layer, scene.id, pushOverlay]);

  const sendRuler = useCallback((points: Pt[] | null, force = false) => {
    const { api, scene, meId, myName, color } = live.current;
    const now = performance.now();
    if (!force && points && now - lastSent.current < 60) return;
    lastSent.current = now;
    api.sendRuler(points ? { userId: meId, sceneId: scene.id, points, color, name: myName } : { userId: meId, points: null });
  }, []);

  /** Guarda um desenho: aparece já com id temporário; o banco devolve o de verdade. */
  const saveDrawing = useCallback(async (kind: MapDrawingKind, points: Pt[], width: number) => {
    const { api, scene, meId, color, opts, isMaster } = live.current;
    const tmp = `tmp-${crypto.randomUUID()}`;
    const row: MapDrawing = {
      id: tmp,
      campaign_id: scene.campaign_id,
      scene_id: scene.id,
      author_id: meId,
      kind,
      points: points.map((p) => [p[0], p[1]] as [number, number]),
      color,
      width,
      mestre: isMaster && opts.secret,
      created_at: new Date().toISOString(),
    };
    api.patch((d) => ({ ...d, drawings: [...d.drawings, row] }));
    const { data, error } = await getBrowserClient().rpc("add_map_drawing", {
      p_scene: scene.id,
      p_kind: kind,
      p_points: row.points,
      p_color: color,
      p_width: width,
      p_mestre: row.mestre,
    });
    if (error || typeof data !== "string") {
      api.patch((d) => ({ ...d, drawings: d.drawings.filter((x) => x.id !== tmp) }));
      return void toast.error(error?.message && !/^(JWT|permission)/i.test(error.message) ? error.message : "Não foi possível guardar o desenho.");
    }
    undoStack.current = [...undoStack.current.slice(-49), data];
    // O tempo real pode ter trazido o de verdade antes da resposta: fica um só.
    api.patch((d) => ({ ...d, drawings: d.drawings.some((x) => x.id === data) ? d.drawings.filter((x) => x.id !== tmp) : d.drawings.map((x) => (x.id === tmp ? { ...x, id: data } : x)) }));
  }, []);

  const removeDrawings = useCallback(async (rows: MapDrawing[]) => {
    const { api } = live.current;
    const ids = rows.map((r) => r.id).filter((id) => !id.startsWith("tmp-"));
    if (!ids.length) return;
    const { error } = await getBrowserClient().rpc("remove_map_drawings", { p_ids: ids });
    if (error) {
      api.patch((d) => ({ ...d, drawings: [...d.drawings, ...rows.filter((r) => !d.drawings.some((x) => x.id === r.id))] }));
      return void toast.error("Não foi possível apagar.");
    }
    api.announceRemoved("map_drawings", ids);
  }, []);

  const saveFog = useCallback(async (op: MapFogOp) => {
    const { api, scene } = live.current;
    const client = getBrowserClient();
    if (!scene.fog) {
      const { error } = await client.rpc("set_scene_fog", { p_scene: scene.id, p_on: true });
      if (!error) {
        toast.info("Névoa ligada nesta cena", "Os jogadores só veem o que você revelar.");
        void api.reload();
      }
    }
    const { data, error } = await client.rpc("add_fog", { p_scene: scene.id, p_mode: op.mode, p_shape: op.shape, p_points: op.points, p_radius: op.radius });
    if (error || data == null) {
      api.patch((d) => ({ ...d, fog: d.fog.filter((x) => x.id !== op.id) }));
      return void toast.error(error?.message ?? "Não foi possível mexer na névoa.");
    }
    const id = Number(data);
    api.patch((d) => ({ ...d, fog: d.fog.some((x) => x.id === id) ? d.fog.filter((x) => x.id !== op.id) : d.fog.map((x) => (x.id === op.id ? { ...x, id } : x)).sort(byFogOrder) }));
  }, []);

  const eraseAt = useCallback((from: Pt, to: Pt, g: Extract<Gesture, { tool: "borracha" }>) => {
    const { api, scene, isMaster, meId } = live.current;
    const r = ERASER_PX / (100 * zoom());
    // Amostras ao longo do movimento (um gesto rápido não pula desenhos).
    const steps = Math.max(1, Math.ceil(Math.hypot(to[0] - from[0], to[1] - from[1]) / (r / 2)));
    const hits = api.data.drawings.filter((d) => {
      if (d.scene_id !== scene.id || (!isMaster && d.author_id !== meId)) return false;
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        if (drawingHit(d, [from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t], r)) return true;
      }
      return false;
    });
    if (!hits.length) return;
    g.erased.push(...hits);
    const gone = new Set(hits.map((h) => h.id));
    api.patch((d) => ({ ...d, drawings: d.drawings.filter((x) => !gone.has(x.id)) }));
  }, [zoom]);

  const areaPoint = (p: Pt, alt: boolean) => (live.current.snapToGrid && !alt ? snap(p) : p);
  const rulerPoint = (p: Pt, alt: boolean) => (live.current.snapToGrid && !alt ? cellCenter(p) : p);

  /** Toque começou no mapa com uma ferramenta. Devolve false se a ferramenta não usa o toque (mover). */
  const down = useCallback(
    (p: Pt, e: { altKey: boolean; tokenId: string | null }) => {
      const { opts, color, isMaster, scene } = live.current;
      switch (tool) {
        case "regua": {
          clearTimeout(rulerClear.current);
          const start = (e.tokenId && tokenCenter(e.tokenId)) || rulerPoint(p, e.altKey);
          gesture.current = { tool: "regua", points: [start, start] };
          myRuler.current = [start, start];
          break;
        }
        case "desenho":
          gesture.current = { tool: "desenho", points: [p] };
          preview.current = { kind: "desenho", drawing: { id: "previa", kind: "traco", points: [[p[0], p[1]]], color, width: opts.width, mestre: isMaster && opts.secret } };
          break;
        case "area": {
          const a = areaPoint(p, e.altKey);
          gesture.current = { tool: "area", a, b: a };
          break;
        }
        case "borracha": {
          const g: Gesture = { tool: "borracha", last: p, erased: [] };
          gesture.current = g;
          eraseAt(p, p, g);
          preview.current = { kind: "anel", at: p, r: ERASER_PX / (100 * zoom()) };
          break;
        }
        case "nevoa": {
          const op: MapFogOp = {
            id: -++tempFog.current,
            campaign_id: scene.campaign_id,
            scene_id: scene.id,
            mode: opts.fogMode,
            shape: opts.fogShape,
            points: opts.fogShape === "pincel" ? [[p[0], p[1]]] : [
              [p[0], p[1]],
              [p[0], p[1]],
            ],
            radius: opts.fogShape === "pincel" ? opts.fogRadius : 0,
          };
          gesture.current = { tool: "nevoa", op };
          live.current.api.patch((d) => ({ ...d, fog: [...d.fog, op] }));
          break;
        }
        default:
          return false;
      }
      pushOverlay();
      return true;
    },
    [tool, tokenCenter, eraseAt, zoom, pushOverlay],
  );

  const move = useCallback(
    (p: Pt, e: { altKey: boolean }) => {
      const g = gesture.current;
      const { opts, color, isMaster, scene, api } = live.current;
      if (!g) {
        // Sem apertar: o anel da borracha e do pincel segue o cursor.
        if (tool === "borracha") preview.current = { kind: "anel", at: p, r: ERASER_PX / (100 * zoom()) };
        else if (tool === "nevoa" && opts.fogShape === "pincel") preview.current = { kind: "anel", at: p, r: opts.fogRadius, color: opts.fogMode === "revelar" ? "#ffffff" : "#9b9ba5" };
        else return;
        return pushOverlay();
      }
      switch (g.tool) {
        case "regua": {
          g.points = [g.points[0]!, rulerPoint(p, e.altKey)];
          myRuler.current = g.points;
          sendRuler(g.points);
          break;
        }
        case "desenho": {
          const last = g.points[g.points.length - 1]!;
          // Um ponto a cada ~2 px de tela: o traço fica liso sem guardar pontos demais.
          if (Math.hypot(p[0] - last[0], p[1] - last[1]) * 100 * zoom() < 2) return;
          g.points.push(p);
          preview.current = { kind: "desenho", drawing: { id: "previa", kind: "traco", points: g.points.map((q) => [q[0], q[1]]), color, width: opts.width, mestre: isMaster && opts.secret } };
          break;
        }
        case "area": {
          g.b = areaPoint(p, e.altKey);
          const kind = opts.area;
          preview.current = {
            kind: "desenho",
            drawing: { id: "previa", kind, points: [[g.a[0], g.a[1]], [g.b[0], g.b[1]]], color, width: kind === "linha" ? LINE_AREA_WIDTH : 0.08, mestre: isMaster && opts.secret },
            label: areaLabel(kind, g.a, g.b, scene.square_size, scene.square_unit),
          };
          break;
        }
        case "borracha":
          eraseAt(g.last, p, g);
          g.last = p;
          preview.current = { kind: "anel", at: p, r: ERASER_PX / (100 * zoom()) };
          break;
        case "nevoa": {
          const pts = g.op.points;
          if (g.op.shape === "pincel") {
            const last = pts[pts.length - 1]!;
            if (Math.hypot(p[0] - last[0], p[1] - last[1]) < g.op.radius * 0.2) return;
            g.op = { ...g.op, points: [...pts, [p[0], p[1]]] };
            preview.current = { kind: "anel", at: p, r: g.op.radius, color: g.op.mode === "revelar" ? "#ffffff" : "#9b9ba5" };
          } else g.op = { ...g.op, points: [pts[0]!, [p[0], p[1]]] };
          const op = g.op;
          api.patch((d) => ({ ...d, fog: d.fog.map((x) => (x.id === op.id ? op : x)) }));
          break;
        }
      }
      pushOverlay();
    },
    [tool, zoom, eraseAt, pushOverlay, sendRuler],
  );

  const up = useCallback(() => {
    const g = gesture.current;
    gesture.current = null;
    if (!g) return;
    const { opts } = live.current;
    switch (g.tool) {
      case "regua":
        sendRuler(g.points, true);
        // A medida fica na tela um instante depois de soltar (dá para ler), e some para todos.
        rulerClear.current = setTimeout(() => {
          myRuler.current = null;
          sendRuler(null, true);
          pushOverlay();
        }, 1600);
        break;
      case "desenho": {
        preview.current = null;
        let tol = 0.75 / (100 * zoom());
        let pts = simplify(g.points, tol);
        while (pts.length > 2000) pts = simplify(g.points, (tol *= 2));
        void saveDrawing("traco", pts, opts.width);
        break;
      }
      case "area": {
        preview.current = null;
        const kind = opts.area;
        if (areaSize(kind, g.a, g.b) >= 0.1) void saveDrawing(kind, [g.a, g.b], kind === "linha" ? LINE_AREA_WIDTH : 0.08);
        break;
      }
      case "borracha":
        if (g.erased.length) void removeDrawings(g.erased);
        break;
      case "nevoa": {
        preview.current = null;
        const op = g.op.shape === "pincel" ? { ...g.op, points: simplify(g.op.points as Pt[], g.op.radius * 0.1).map((p) => [p[0], p[1]] as [number, number]) } : g.op;
        const empty = op.shape === "retangulo" && distance(op.points[0]!, op.points[1]!, "real") < 0.1;
        if (empty) live.current.api.patch((d) => ({ ...d, fog: d.fog.filter((x) => x.id !== op.id) }));
        else void saveFog(op);
        break;
      }
    }
    pushOverlay();
  }, [zoom, saveDrawing, removeDrawings, saveFog, pushOverlay, sendRuler]);

  /** Segundo dedo (pinça) ou gesto cancelado: desfaz o que estava pela metade. */
  const cancel = useCallback(() => {
    const g = gesture.current;
    gesture.current = null;
    preview.current = null;
    const { api } = live.current;
    if (g?.tool === "regua") {
      myRuler.current = null;
      sendRuler(null, true);
    } else if (g?.tool === "borracha" && g.erased.length) {
      api.patch((d) => ({ ...d, drawings: [...d.drawings, ...g.erased] }));
    } else if (g?.tool === "nevoa") {
      api.patch((d) => ({ ...d, fog: d.fog.filter((x) => x.id !== g.op.id) }));
    }
    pushOverlay();
  }, [pushOverlay, sendRuler]);

  /** O cursor saiu do mapa: some o anel. */
  const leave = useCallback(() => {
    if (gesture.current || preview.current?.kind !== "anel") return;
    preview.current = null;
    pushOverlay();
  }, [pushOverlay]);

  const undo = useCallback(async () => {
    const { api, scene, isMaster } = live.current;
    if (tool === "nevoa" && isMaster) {
      const last = [...api.data.fog].reverse().find((x) => x.scene_id === scene.id);
      // Pincelada ainda guardando (id provisório): o banco apagaria a anterior. Espera ela chegar.
      if (!last || last.id < 0) return;
      api.patch((d) => ({ ...d, fog: d.fog.filter((x) => x.id !== last.id) }));
      const { error } = await getBrowserClient().rpc("undo_fog", { p_scene: scene.id });
      if (error) {
        toast.error("Não foi possível desfazer.");
        void api.reload();
      } else api.announceRemoved("map_fog", [last.id]);
      return;
    }
    while (undoStack.current.length) {
      const id = undoStack.current.pop()!;
      const row = api.data.drawings.find((x) => x.id === id);
      if (!row) continue;
      api.patch((d) => ({ ...d, drawings: d.drawings.filter((x) => x.id !== id) }));
      return void removeDrawings([row]);
    }
  }, [tool, removeDrawings]);

  // Atalhos: V, R, P, A, E, O (mestre); Esc volta a mover.
  useHotkey(TOOL_KEYS, (e) => {
    const t = TOOL_LIST.find((x) => x.key === e.key.toLowerCase());
    if (t) setTool(t.id);
  });
  useHotkey("escape", () => setTool("mover"), tool !== "mover");
  // Ctrl/⌘+Z desfaz o último desenho (ou a última pincelada da névoa). Num campo de texto, o Ctrl+Z é do campo.
  const undoRef = useRef(undo);
  useEffect(() => {
    undoRef.current = undo;
  });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== "z" || !(e.metaKey || e.ctrlKey) || e.shiftKey || e.altKey || isTyping(e)) return;
      if (document.querySelector('[role="dialog"]:not([data-toast] *), [role="menu"]')) return;
      e.preventDefault();
      void undoRef.current();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // Trocar de cena larga o que estava pela metade.
  useEffect(() => {
    gesture.current = null;
    preview.current = null;
    myRuler.current = null;
  }, [scene.id]);

  useEffect(() => () => clearTimeout(rulerClear.current), []);

  return { tool, setTool, allowed, opts, setOpts, color, down, move, up, cancel, leave, undo, busy: () => gesture.current !== null };
}

export type MapTools = ReturnType<typeof useMapTools>;

/** Botões das ferramentas (na coluna da esquerda, junto do zoom). */
export function MapToolButtons({ tools, side }: { tools: MapTools; side: "right" | "top" }) {
  return (
    <div className={styles.toolButtons} role="group" aria-label="Ferramentas do mapa">
      {TOOL_LIST.filter((t) => tools.allowed(t.id)).map((t) => (
        <IconButton
          key={t.id}
          icon={t.icon}
          variant="ghost"
          label={`${t.label} (${t.key.toUpperCase()})`}
          tooltipSide={side}
          aria-pressed={tools.tool === t.id}
          onClick={() => tools.setTool(t.id)}
        />
      ))}
    </div>
  );
}

/** Opções da ferramenta escolhida: uma barrinha acima das ações do jogo. */
export function ToolOptionsBar({ tools, api, scene, isMaster }: { tools: MapTools; api: MapApi; scene: MapScene; isMaster: boolean }) {
  const { tool, opts, setOpts, color } = tools;
  if (tool === "mover") return null;
  const set = (patch: Partial<ToolOptions>) => setOpts((o) => ({ ...o, ...patch }));
  const colors = (
    <div className={styles.swatches} role="group" aria-label="Cor">
      {[...new Set([color, ...DRAW_COLORS])].slice(0, 9).map((c) => (
        <button key={c} type="button" className={styles.swatch} style={{ background: c }} aria-label={COLOR_NAMES[c] ?? "Sua cor"} title={COLOR_NAMES[c] ?? "Sua cor"} aria-pressed={c === color} onClick={() => set({ color: c })} />
      ))}
    </div>
  );
  const secret = isMaster && (
    <label className={styles.optCheck}>
      <input type="checkbox" role="switch" checked={opts.secret} onChange={(e) => set({ secret: e.target.checked })} />
      Só eu vejo
    </label>
  );
  const sep = <span className={styles.optSep} aria-hidden="true" />;

  return (
    <div className={styles.toolOptions} role="toolbar" aria-label="Opções da ferramenta">
      {tool === "regua" && <RulerOptions scene={scene} isMaster={isMaster} />}
      {tool === "desenho" && (
        <>
          {colors}
          {sep}
          <div className={styles.segment} role="group" aria-label="Espessura">
            {WIDTHS.map((w) => (
              <button key={w.w} type="button" aria-pressed={opts.width === w.w} title={w.nome} aria-label={w.nome} onClick={() => set({ width: w.w })}>
                <span className={styles.widthDot} style={{ width: 4 + w.w * 60, height: 4 + w.w * 60 }} />
              </button>
            ))}
          </div>
          {secret && (
            <>
              {sep}
              {secret}
            </>
          )}
        </>
      )}
      {tool === "area" && (
        <>
          <div className={styles.segment} role="group" aria-label="Forma">
            {AREAS.map((a) => (
              <button key={a.id} type="button" aria-pressed={opts.area === a.id} onClick={() => set({ area: a.id })}>
                {a.nome}
              </button>
            ))}
          </div>
          {sep}
          {colors}
          {secret && (
            <>
              {sep}
              {secret}
            </>
          )}
        </>
      )}
      {tool === "borracha" && <EraserOptions api={api} scene={scene} isMaster={isMaster} />}
      {tool === "nevoa" && (
        <>
          <div className={styles.segment} role="group" aria-label="Revelar ou esconder">
            <button type="button" aria-pressed={opts.fogMode === "revelar"} onClick={() => set({ fogMode: "revelar" })}>
              Revelar
            </button>
            <button type="button" aria-pressed={opts.fogMode === "esconder"} onClick={() => set({ fogMode: "esconder" })}>
              Esconder
            </button>
          </div>
          <div className={styles.segment} role="group" aria-label="Forma">
            <button type="button" aria-pressed={opts.fogShape === "pincel"} onClick={() => set({ fogShape: "pincel" })}>
              Pincel
            </button>
            <button type="button" aria-pressed={opts.fogShape === "retangulo"} onClick={() => set({ fogShape: "retangulo" })}>
              Retângulo
            </button>
          </div>
          {opts.fogShape === "pincel" && (
            <div className={styles.segment} role="group" aria-label="Tamanho do pincel">
              {FOG_SIZES.map((s) => (
                <button key={s.r} type="button" aria-pressed={opts.fogRadius === s.r} aria-label={`Pincel ${s.nome === "P" ? "pequeno" : s.nome === "M" ? "médio" : "grande"}`} onClick={() => set({ fogRadius: s.r })}>
                  {s.nome}
                </button>
              ))}
            </div>
          )}
          {sep}
          <FogActions api={api} scene={scene} onUndo={() => void tools.undo()} />
        </>
      )}
    </div>
  );
}

function RulerOptions({ scene, isMaster }: { scene: MapScene; isMaster: boolean }) {
  const diag = DIAGONALS.find((d) => d.id === scene.diagonal)?.nome ?? "";
  const text = `1 quadrado = ${fmtNumber(scene.square_size)} ${scene.square_unit} · ${diag.toLowerCase()}`;
  if (!isMaster) return <span className={styles.optText}>{text}. Arraste para medir; todos veem.</span>;
  return (
    <>
      <span className={styles.optText}>{text}</span>
      <Popover.Root>
        <Popover.Trigger render={<Button variant="ghost">Mudar a medida</Button>} />
        <Popover.Popup side="top" title="Medida da régua">
          <MeasureForm key={`${scene.id}:${scene.square_size}:${scene.square_unit}:${scene.diagonal}`} scene={scene} />
        </Popover.Popup>
      </Popover.Root>
    </>
  );
}

function MeasureForm({ scene }: { scene: MapScene }) {
  const [size, setSize] = useState(String(scene.square_size).replace(".", ","));
  const [unit, setUnit] = useState(scene.square_unit);
  const [diagonal, setDiagonal] = useState<MapDiagonal>(scene.diagonal);
  const [saving, setSaving] = useState(false);
  return (
    <form
      className={styles.measureForm}
      onSubmit={async (e) => {
        e.preventDefault();
        const n = Number(size.replace(",", "."));
        if (!Number.isFinite(n) || n <= 0) return void toast.error("Escreva quanto vale um quadrado (maior que zero).");
        setSaving(true);
        const { error } = await getBrowserClient().rpc("set_scene_measure", { p_scene: scene.id, p_size: n, p_unit: unit, p_diagonal: diagonal });
        setSaving(false);
        if (error) toast.error(error.message);
        else toast.success("Medida salva");
      }}
    >
      <div className={styles.measureRow}>
        <label>
          <span>Um quadrado vale</span>
          <input inputMode="decimal" value={size} onChange={(e) => setSize(e.target.value.replace(/[^\d,.]/g, "").slice(0, 8))} />
        </label>
        <label>
          <span>Unidade</span>
          <input value={unit} maxLength={8} onChange={(e) => setUnit(e.target.value)} />
        </label>
      </div>
      <label>
        <span>Diagonais</span>
        <select value={diagonal} onChange={(e) => setDiagonal(e.target.value as MapDiagonal)}>
          {DIAGONALS.map((d) => (
            <option key={d.id} value={d.id}>
              {d.nome}
            </option>
          ))}
        </select>
      </label>
      <Button type="submit" variant="primary" loading={saving} loadingLabel="Salvando…">
        Salvar
      </Button>
    </form>
  );
}

function EraserOptions({ api, scene, isMaster }: { api: MapApi; scene: MapScene; isMaster: boolean }) {
  const clear = async (everyone: boolean) => {
    if (everyone && !confirm("Apagar todos os desenhos e áreas desta cena, de todo mundo?")) return;
    const { error } = await getBrowserClient().rpc("clear_map_drawings", { p_scene: scene.id, p_everyone: everyone });
    if (error) return void toast.error(error.message);
    await api.reload();
    api.sync();
  };
  return (
    <>
      <span className={styles.optText}>{isMaster ? "Passe sobre um desenho para apagar." : "Passe sobre um desenho seu para apagar."}</span>
      <Button variant="ghost" onClick={() => void clear(false)}>
        Apagar os meus
      </Button>
      {isMaster && (
        <Button variant="ghost" onClick={() => void clear(true)}>
          Apagar todos
        </Button>
      )}
    </>
  );
}

function FogActions({ api, scene, onUndo }: { api: MapApi; scene: MapScene; onUndo: () => void }) {
  const all = async (mode: "revelar" | "esconder") => {
    const client = getBrowserClient();
    if (!scene.fog) await client.rpc("set_scene_fog", { p_scene: scene.id, p_on: true });
    const { error } = await client.rpc("add_fog", { p_scene: scene.id, p_mode: mode, p_shape: "tudo", p_points: null, p_radius: 0 });
    if (error) return void toast.error(error.message);
    await api.reload();
    api.sync();
  };
  return (
    <>
      <IconButton icon="back" variant="ghost" label="Desfazer (Ctrl/⌘+Z)" tooltipSide="top" onClick={onUndo} />
      <Button variant="ghost" onClick={() => void all("revelar")}>
        Revelar tudo
      </Button>
      <Button variant="ghost" onClick={() => void all("esconder")}>
        Esconder tudo
      </Button>
      <label className={cx(styles.optCheck)}>
        <input
          type="checkbox"
          role="switch"
          checked={scene.fog}
          onChange={async (e) => {
            const { error } = await getBrowserClient().rpc("set_scene_fog", { p_scene: scene.id, p_on: e.target.checked });
            if (error) toast.error(error.message);
            else void api.reload();
          }}
        />
        Névoa ligada
      </label>
    </>
  );
}
