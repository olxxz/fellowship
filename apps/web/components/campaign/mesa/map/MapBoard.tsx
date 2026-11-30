"use client";

import type { Character, MapScene, MapToken, TokenPreset } from "@fellowship/db";
import { ContextMenu, IconButton, Menu, cx, toast } from "@fellowship/ui";
import { TokenFace } from "./TokenFace";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { prepareImage, prepareObjectImage, uploadPublic } from "@/lib/upload";
import type { MapApi } from "./useMapData";
import styles from "./MapBoard.module.sass";

export interface GridSpec {
  cell: number | null;
  x: number;
  y: number;
  show: boolean;
}

interface View {
  x: number;
  y: number;
  z: number;
}

type CtxTarget = { kind: "token"; token: MapToken; x: number; y: number } | { kind: "map"; x: number; y: number } | null;

/** Pixels do tabuleiro por quadrado (1 unidade = 1 quadrado). As posições são em quadrados, sem limite. */
export const CELL = 100;
const MIN_Z = 0.05;
const MAX_Z = 6;
// Centro da vista (em quadrados), para pôr coisas novas onde o mestre está olhando.
let lastCenter = { x: 10, y: 6 };
export const mapCenter = () => ({ ...lastCenter });

/**
 * Tabuleiro do mapa: ocupa o palco inteiro. Roda do mouse ou pinça dão zoom, arrastar o fundo move a vista.
 * O mestre arrasta qualquer ficha; o jogador, as dos personagens dele. Alt+clique chama atenção num ponto.
 * Soltar uma imagem sobre uma ficha troca a imagem dela; no mapa, cria uma ficha ali (mestre).
 */
export function MapBoard({
  api,
  scene,
  grid,
  characters,
  meId,
  myColor,
  isMaster,
  uploadFolder,
  onOpenSheet,
  onPinSheet,
  onSpeakAs,
  onRollAs,
  onEditToken,
  onNotes,
  onAddHere,
  zoomHost,
  activeTokenId,
  onAddToCombat,
  editTiles = false,
  onCreateSheet,
}: {
  api: MapApi;
  scene: MapScene;
  grid: GridSpec;
  characters: Character[];
  meId: string;
  myColor: string;
  isMaster: boolean;
  uploadFolder: string;
  onOpenSheet: (characterId: string) => void;
  onPinSheet: (characterId: string) => void;
  /** Mestre: falar no ingame como este personagem. */
  onSpeakAs?: (c: { id: string; name: string }) => void;
  /** Rolar dados com este personagem (mestre: qualquer um; jogador: o dele). */
  onRollAs?: (c: { id: string; name: string }) => void;
  onEditToken: (token: MapToken) => void;
  onNotes: (token: MapToken) => void;
  onAddHere: (x: number, y: number) => void;
  /** Onde pôr os botões de zoom (a coluna da esquerda). Sem ele, ficam no canto do mapa. */
  zoomHost?: HTMLElement | null;
  /** Ficha da vez no combate (acesa no mapa). */
  activeTokenId?: string | null;
  /** Mestre com combate aberto: pôr esta ficha no combate. */
  onAddToCombat?: (t: MapToken) => void;
  /** Mestre ajustando as imagens do mapa: dá para arrastar as peças de mapa (fora disso elas não pegam o clique). */
  editTiles?: boolean;
  /** Mestre: criar uma ficha de NPC para um token avulso (ex.: o lobo). */
  onCreateSheet?: (t: MapToken) => void;
}) {
  const { data, pings, rpc, ping, dragRef, moveLocal } = api;
  const viewport = useRef<HTMLDivElement>(null);
  const board = useRef<HTMLDivElement>(null);
  // Proporção (altura/largura) de cada imagem de mapa, lida ao carregar.
  const [aspects, setAspects] = useState<Record<string, number>>({});
  const [view, setView] = useState<View>({ x: 0, y: 0, z: 1 });
  const viewRef = useRef(view);
  useEffect(() => {
    viewRef.current = view;
  }, [view]);
  const [dragging, setDragging] = useState<string | null>(null);
  const [panning, setPanning] = useState(false);
  const [ctx, setCtx] = useState<CtxTarget>(null);
  const [dropTarget, setDropTarget] = useState(false);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const gesture = useRef<{
    dist: number;
    z: number;
    mid: { x: number; y: number };
    view: View;
  } | null>(null);
  const fitted = useRef<string | null>(null);

  const byChar = new Map(characters.map((c) => [c.id, c]));
  const sceneTokens = data.tokens.filter((t) => t.scene_id === scene.id);
  const tiles = sceneTokens.filter((t) => t.kind === "mapa");
  // Cena antiga (posições 0–1) ainda não convertida: mostra convertido usando a proporção da primeira imagem.
  const legacyAspect = scene.legacy_cols && tiles[0] ? aspects[tiles[0].id] : undefined;
  const tokens = sceneTokens.filter((t) => t.kind !== "mapa").map((t) => (scene.legacy_cols && legacyAspect ? { ...t, x: t.x * scene.legacy_cols, y: t.y * scene.legacy_cols * legacyAspect } : t));
  const objects = tokens.filter((t) => t.kind === "objeto");
  const fichas = tokens.filter((t) => t.kind === "ficha");
  const tileH = (t: MapToken) => t.h ?? (t.w ?? 20) * (aspects[t.id] ?? 0.625);

  const cellPx = grid.cell ? CELL : null;
  const tokenPx = (t: MapToken) => CELL * t.size;

  // O mestre termina a conversão da cena antiga assim que sabe a proporção da imagem.
  const converting = useRef<string | null>(null);
  useEffect(() => {
    if (!isMaster || !scene.legacy_cols || !legacyAspect || converting.current === scene.id) return;
    converting.current = scene.id;
    void rpc("convert_legacy_scene", { p_scene: scene.id, p_aspect: legacyAspect });
  }, [isMaster, scene.id, scene.legacy_cols, legacyAspect, rpc]);

  // Encaixa o que existe na cena (imagens e fichas) na tela: ao abrir a cena e no botão.
  const fit = useCallback(() => {
    const vp = viewport.current;
    if (!vp) return;
    const r = vp.getBoundingClientRect();
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const t of tiles) {
      minX = Math.min(minX, t.x);
      minY = Math.min(minY, t.y);
      maxX = Math.max(maxX, t.x + (t.w ?? 20));
      maxY = Math.max(maxY, t.y + tileH(t));
    }
    for (const t of tokens) {
      minX = Math.min(minX, t.x - t.size);
      minY = Math.min(minY, t.y - t.size);
      maxX = Math.max(maxX, t.x + t.size);
      maxY = Math.max(maxY, t.y + t.size);
    }
    if (!Number.isFinite(minX)) [minX, minY, maxX, maxY] = [0, 0, 20, 12];
    const w = (maxX - minX) * CELL;
    const h = (maxY - minY) * CELL;
    const z = Math.min(MAX_Z, Math.max(MIN_Z, Math.min(r.width / w, r.height / h) * 0.92));
    setView({ z, x: (r.width - w * z) / 2 - minX * CELL * z, y: (r.height - h * z) / 2 - minY * CELL * z });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tiles.length, tokens.length, aspects, scene.id]);

  // Encaixa ao abrir a cena e de novo quando as imagens carregam (antes disso a altura delas é desconhecida).
  const ready = tiles.every((t) => t.h || aspects[t.id]);
  useLayoutEffect(() => {
    const key = `${scene.id}:${ready}`;
    if (fitted.current === key) return;
    fitted.current = key;
    fit();
  }, [scene.id, ready, fit]);

  // Guarda o centro da vista (para pôr coisas novas ali).
  useEffect(() => {
    const vp = viewport.current;
    if (!vp) return;
    const r = vp.getBoundingClientRect();
    lastCenter = { x: (r.width / 2 - view.x) / (CELL * view.z), y: (r.height / 2 - view.y) / (CELL * view.z) };
  }, [view]);

  // Reencaixa se o palco mudar muito de tamanho (chat aberto/fechado, modo imersivo) e o mapa estiver encaixado.
  useEffect(() => {
    const vp = viewport.current;
    if (!vp) return;
    let last = vp.getBoundingClientRect();
    const ro = new ResizeObserver(() => {
      const r = vp.getBoundingClientRect();
      if (Math.abs(r.width - last.width) > 40 || Math.abs(r.height - last.height) > 40) fit();
      last = r;
    });
    ro.observe(vp);
    return () => ro.disconnect();
  }, [fit]);

  function zoomAt(factor: number, cx: number, cy: number) {
    setView((v) => {
      const z = Math.min(MAX_Z, Math.max(MIN_Z, v.z * factor));
      const k = z / v.z;
      return { z, x: cx - (cx - v.x) * k, y: cy - (cy - v.y) * k };
    });
  }

  function zoomCenter(factor: number) {
    const r = viewport.current!.getBoundingClientRect();
    zoomAt(factor, r.width / 2, r.height / 2);
  }

  // Roda do mouse: zoom em volta do cursor (precisa de ouvinte não passivo para impedir a rolagem da página).
  useEffect(() => {
    const vp = viewport.current;
    if (!vp) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = vp.getBoundingClientRect();
      const delta = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
      zoomAt(Math.exp(-delta * (e.ctrlKey ? 0.01 : 0.0015)), e.clientX - r.left, e.clientY - r.top);
    };
    vp.addEventListener("wheel", onWheel, { passive: false });
    return () => vp.removeEventListener("wheel", onWheel);
  }, []);

  /** Ponto da tela → posição no mapa, em quadrados. */
  function toMap(clientX: number, clientY: number) {
    const r = viewport.current!.getBoundingClientRect();
    const v = viewRef.current;
    return { x: (clientX - r.left - v.x) / (CELL * v.z), y: (clientY - r.top - v.y) / (CELL * v.z) };
  }

  function snap(t: MapToken, p: { x: number; y: number }, free: boolean) {
    if (!grid.cell || free) return p;
    const cw = 1;
    const ch = 1;
    const ox = 0;
    const oy = 0;
    const even = Math.round(t.size) % 2 === 0;
    // Miúda (menor que 1 quadrado): encaixa nos cantos, no meio das bordas ou no centro do quadrado.
    const small = t.size < 1;
    const half = Math.min(0.5, t.size / 2);
    const f = (v: number, o: number, c: number) => {
      if (small) {
        const n = Math.floor((v - o) / c);
        const r = (v - o) / c - n;
        const spots = [half, 0.5, 1 - half];
        const best = spots.reduce((a, b) => (Math.abs(b - r) < Math.abs(a - r) ? b : a));
        return o + (n + best) * c;
      }
      return even ? o + Math.round((v - o) / c) * c : o + (Math.floor((v - o) / c) + 0.5) * c;
    };
    return { x: f(p.x, ox, cw), y: f(p.y, oy, ch) };
  }

  // Fichas novas (postas pelo mestre: personagens, biblioteca, nova ficha, imagem solta) já entram encaixadas na grade.
  const known = useRef<Set<string> | null>(null);
  useEffect(() => {
    const ids = new Set(data.tokens.map((t) => t.id));
    const before = known.current;
    known.current = ids;
    if (!before || !isMaster || !grid.cell || scene.legacy_cols) return;
    for (const t of data.tokens) {
      if (before.has(t.id) || t.scene_id !== scene.id || t.kind === "mapa") continue;
      const p = snap(t, { x: t.x, y: t.y }, false);
      if (Math.abs(p.x - t.x) > 1e-4 || Math.abs(p.y - t.y) > 1e-4) {
        moveLocal(t.id, p.x, p.y);
        void drop(t.id, p.x, p.y);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data.tokens]);

  const canMove = (t: MapToken) => !scene.legacy_cols && (isMaster || (t.kind === "ficha" && !!t.character_id && byChar.get(t.character_id)?.owner_id === meId));

  async function drop(id: string, x: number, y: number) {
    const { getBrowserClient } = await import("@/lib/supabase/client");
    const { error } = await getBrowserClient().rpc("move_map_token", {
      p_token: id,
      p_x: x,
      p_y: y,
    });
    if (error) toast.error("Não foi possível mover a ficha.");
  }

  // Fundo: arrastar move a vista; dois dedos dão zoom; Alt+clique chama atenção.
  function onBackgroundDown(e: React.PointerEvent) {
    if (e.button === 2) return;
    if (e.altKey && e.button === 0) {
      const p = toMap(e.clientX, e.clientY);
      ping({ ...p, color: myColor, sceneId: scene.id });
      return;
    }
    viewport.current!.setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()] as [{ x: number; y: number }, { x: number; y: number }];
      const r = viewport.current!.getBoundingClientRect();
      gesture.current = {
        dist: Math.hypot(a.x - b.x, a.y - b.y),
        z: viewRef.current.z,
        mid: { x: (a.x + b.x) / 2 - r.left, y: (a.y + b.y) / 2 - r.top },
        view: viewRef.current,
      };
    }
    setPanning(true);
  }

  function onBackgroundMove(e: React.PointerEvent) {
    const prev = pointers.current.get(e.pointerId);
    if (!prev) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size === 2 && gesture.current) {
      const [a, b] = [...pointers.current.values()] as [{ x: number; y: number }, { x: number; y: number }];
      const g = gesture.current;
      const r = viewport.current!.getBoundingClientRect();
      const z = Math.min(MAX_Z, Math.max(MIN_Z, (g.z * Math.hypot(a.x - b.x, a.y - b.y)) / g.dist));
      const mid = { x: (a.x + b.x) / 2 - r.left, y: (a.y + b.y) / 2 - r.top };
      const k = z / g.view.z;
      setView({
        z,
        x: mid.x - (g.mid.x - g.view.x) * k,
        y: mid.y - (g.mid.y - g.view.y) * k,
      });
      return;
    }
    setView((v) => ({
      ...v,
      x: v.x + e.clientX - prev.x,
      y: v.y + e.clientY - prev.y,
    }));
  }

  function onBackgroundUp(e: React.PointerEvent) {
    pointers.current.delete(e.pointerId);
    if (pointers.current.size < 2) gesture.current = null;
    if (pointers.current.size === 0) setPanning(false);
  }

  // Soltar imagem: sobre uma ficha troca a imagem; no mapa cria uma ficha ali.
  async function onDropFile(e: React.DragEvent) {
    setDropTarget(false);
    const file = [...e.dataTransfer.files].find((f) => f.type.startsWith("image/"));
    if (!file || !isMaster) return;
    e.preventDefault();
    const tokenEl = (e.target as HTMLElement).closest<HTMLElement>("[data-token-id]");
    const p = toMap(e.clientX, e.clientY);
    toast.info("Enviando imagem…");
    try {
      const target = tokenEl ? data.tokens.find((t) => t.id === tokenEl.dataset.tokenId) : null;
      // PNG/WebP soltos no mapa viram objeto (mantém o fundo transparente, sem recorte); fotos viram ficha redonda.
      const asObject = target ? target.kind === "objeto" : file.type === "image/png" || file.type === "image/webp";
      const blob = asObject ? await prepareObjectImage(file) : await prepareImage(file, "square");
      const url = await uploadPublic("cenarios", uploadFolder, asObject ? "objeto" : "ficha", blob);
      if (target)
        await rpc("update_map_token", {
          p_token: target.id,
          p_label: target.label,
          p_color: target.color,
          p_image: url,
          p_size: target.size,
          p_hidden: target.hidden,
          p_icon: target.icon,
        });
      else {
        const label = file.name.replace(/\.[^.]+$/, "").slice(0, 40) || "Ficha";
        await rpc("add_map_token", {
          p_scene: scene.id,
          p_label: label,
          p_color: "#9b9ba5",
          p_image: url,
          p_kind: asObject ? "objeto" : "ficha",
          p_size: 1,
          p_x: p.x,
          p_y: p.y,
          p_hidden: false,
        });
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Não foi possível enviar a imagem.");
    }
  }

  /** Arrastar uma imagem de mapa (mestre, ajustando a cena): encaixa mantendo o alinhamento da grade dela. */
  function tileDrag(t: MapToken) {
    let start: { px: number; py: number; x: number; y: number } | null = null;
    return {
      onPointerDown: (e: React.PointerEvent) => {
        if (e.button !== 0) return;
        e.stopPropagation();
        e.currentTarget.setPointerCapture(e.pointerId);
        const p = toMap(e.clientX, e.clientY);
        start = { px: p.x, py: p.y, x: t.x, y: t.y };
        dragRef.current = t.id;
        setDragging(t.id);
      },
      onPointerMove: (e: React.PointerEvent) => {
        if (!start || dragRef.current !== t.id) return;
        const p = toMap(e.clientX, e.clientY);
        moveLocal(t.id, start.x + p.x - start.px, start.y + p.y - start.py);
      },
      onPointerUp: (e: React.PointerEvent) => {
        if (!start || dragRef.current !== t.id) return;
        const p = toMap(e.clientX, e.clientY);
        let x = start.x + p.x - start.px;
        let y = start.y + p.y - start.py;
        if (!e.altKey) {
          const fx = start.x - Math.floor(start.x);
          const fy = start.y - Math.floor(start.y);
          x = Math.round(x - fx) + fx;
          y = Math.round(y - fy) + fy;
        }
        start = null;
        moveLocal(t.id, x, y);
        dragRef.current = null;
        setDragging(null);
        void rpc("set_map_tile", { p_token: t.id, p_x: x, p_y: y, p_w: t.w ?? 20, p_h: t.h ?? null });
      },
    };
  }

  /** Alça no canto da imagem de mapa: arrastar muda a largura (a altura acompanha a proporção). */
  function tileResize(t: MapToken) {
    let start: { px: number; w: number } | null = null;
    return {
      onPointerDown: (e: React.PointerEvent) => {
        e.stopPropagation();
        e.currentTarget.setPointerCapture(e.pointerId);
        start = { px: toMap(e.clientX, e.clientY).x, w: t.w ?? 20 };
        dragRef.current = t.id;
      },
      onPointerMove: (e: React.PointerEvent) => {
        if (!start) return;
        const w = Math.max(1, start.w + toMap(e.clientX, e.clientY).x - start.px);
        api.setLocal(t.id, { w });
      },
      onPointerUp: (e: React.PointerEvent) => {
        if (!start) return;
        let w = Math.max(1, start.w + toMap(e.clientX, e.clientY).x - start.px);
        if (!e.altKey) w = Math.round(w * 4) / 4;
        start = null;
        dragRef.current = null;
        api.setLocal(t.id, { w });
        void rpc("set_map_tile", { p_token: t.id, p_x: t.x, p_y: t.y, p_w: w, p_h: t.h ?? null });
      },
    };
  }

  function tokenProps(t: MapToken) {
    const movable = canMove(t);
    const px = tokenPx(t);
    return {
      "data-token-id": t.id,
      style: { left: t.x * CELL, top: t.y * CELL, width: px, height: px, ["--rot" as string]: `${t.kind === "objeto" ? t.rotation : 0}deg` },
      onPointerDown: (e: React.PointerEvent) => {
        e.stopPropagation();
        if (e.button !== 0) return;
        if (e.altKey) return ping({ x: t.x, y: t.y, color: myColor, sceneId: scene.id });
        if (!movable) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        dragRef.current = t.id;
        setDragging(t.id);
      },
      onPointerMove: (e: React.PointerEvent) => {
        if (dragRef.current !== t.id) return;
        const p = toMap(e.clientX, e.clientY);
        moveLocal(t.id, p.x, p.y);
      },
      onPointerUp: (e: React.PointerEvent) => {
        if (dragRef.current !== t.id) return;
        const p = snap(t, toMap(e.clientX, e.clientY), e.altKey);
        moveLocal(t.id, p.x, p.y);
        dragRef.current = null;
        setDragging(null);
        void drop(t.id, p.x, p.y);
      },
      onDoubleClick: () => {
        if (t.character_id) onOpenSheet(t.character_id);
        else if (isMaster) onNotes(t);
      },
      onKeyDown: (e: React.KeyboardEvent) => {
        if (e.key === "Enter" && t.character_id) return onOpenSheet(t.character_id);
        if (isMaster && (e.key === "Delete" || e.key === "Backspace")) {
          e.preventDefault();
          return void rpc("remove_map_token", { p_token: t.id });
        }
        if (!movable) return;
        const cw = grid.cell ? 1 : 0.25;
        const ch = cw;
        const d = {
          ArrowLeft: [-cw, 0],
          ArrowRight: [cw, 0],
          ArrowUp: [0, -ch],
          ArrowDown: [0, ch],
        }[e.key];
        if (!d) return;
        e.preventDefault();
        const x = t.x + d[0]!;
        const y = t.y + d[1]!;
        moveLocal(t.id, x, y);
        void drop(t.id, x, y);
      },
      onContextMenuCapture: () => setCtx({ kind: "token", token: t, x: t.x, y: t.y }),
    };
  }

  const ctxToken = ctx?.kind === "token" ? (data.tokens.find((t) => t.id === ctx.token.id) ?? ctx.token) : null;
  const ctxChar = ctxToken?.character_id ? byChar.get(ctxToken.character_id) : undefined;

  // Zoom: só a porcentagem; ao passar o mouse (ou focar) aparecem +, − e encaixar. Fica na coluna da esquerda.
  const zoomEl = (
    <div className={cx(styles.zoom, zoomHost && styles.zoomColumn)} role="group" aria-label="Zoom do mapa">
      <span className={styles.zoomMore}>
        <IconButton icon="minus" variant="ghost" label="Afastar" tooltipSide={zoomHost ? "right" : "top"} onClick={() => zoomCenter(0.8)} />
      </span>
      <button type="button" className={styles.zoomValue} title="Encaixar o mapa na tela" onClick={fit}>
        {Math.round(view.z * 100)}%
      </button>
      <span className={styles.zoomMore}>
        <IconButton icon="plus" variant="ghost" label="Aproximar" tooltipSide={zoomHost ? "right" : "top"} onClick={() => zoomCenter(1.25)} />
        <IconButton icon="fullscreen" variant="ghost" label="Encaixar o mapa na tela" tooltipSide={zoomHost ? "right" : "top"} onClick={fit} />
      </span>
    </div>
  );

  return (
    <div className={styles.wrap}>
      <ContextMenu.Root>
        <ContextMenu.Trigger
          render={<div />}
          ref={viewport}
          className={cx(styles.viewport, panning && styles.panning, dropTarget && styles.dropTarget)}
          style={{
            ["--z" as string]: view.z,
            // Pontilhado atrás de tudo, seguindo a grade (tela infinita).
            backgroundSize: `${CELL * view.z}px ${CELL * view.z}px`,
            backgroundPosition: `${view.x}px ${view.y}px`,
          }}
          onPointerDown={onBackgroundDown}
          onPointerMove={onBackgroundMove}
          onPointerUp={onBackgroundUp}
          onPointerCancel={onBackgroundUp}
          onContextMenuCapture={(e: React.MouseEvent) => {
            if ((e.target as HTMLElement).closest("[data-token-id]")) return;
            setCtx({ kind: "map", ...toMap(e.clientX, e.clientY) });
          }}
          onDragOver={(e: React.DragEvent) => {
            if (!isMaster || ![...e.dataTransfer.types].includes("Files")) return;
            e.preventDefault();
            setDropTarget(true);
          }}
          onDragLeave={() => setDropTarget(false)}
          onDrop={(e: React.DragEvent) => void onDropFile(e)}
          aria-label={`Mapa: ${scene.name}. Roda do mouse para zoom, arraste o fundo para mover.`}
        >
          {/* Camada 1: chão e imagens do mapa (peças). */}
          <div className={styles.board} style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.z})` }}>
            {(scene.floor || tiles.length === 0) && <div className={cx(styles.blank, styles.floorInfinite)} data-floor={scene.floor ?? "lajota"} />}
            {tiles.map((t) => (
              <div key={t.id} className={styles.tileWrap}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  key={t.id}
                  data-token-id={t.id}
                  className={cx(styles.tile, editTiles && styles.tileEditable, dragging === t.id && styles.dragging)}
                  src={t.image_url ?? undefined}
                  alt=""
                  draggable={false}
                  style={{ left: t.x * CELL, top: t.y * CELL, width: (t.w ?? 20) * CELL, height: t.h ? t.h * CELL : undefined }}
                  onLoad={(e) => {
                    const img = e.currentTarget;
                    if (img.naturalWidth) {
                      const a = img.naturalHeight / img.naturalWidth;
                      setAspects((cur) => (cur[t.id] === a ? cur : { ...cur, [t.id]: a }));
                    }
                  }}
                  {...(editTiles && isMaster ? tileDrag(t) : {})}
                  onContextMenuCapture={() => editTiles && setCtx({ kind: "token", token: t, x: t.x, y: t.y })}
                />
                {editTiles && isMaster && (
                  <span
                    className={styles.tileHandle}
                    title="Arraste para mudar o tamanho (mantém a proporção)"
                    style={{ left: (t.x + (t.w ?? 20)) * CELL, top: (t.y + tileH(t)) * CELL }}
                    {...tileResize(t)}
                  />
                )}
              </div>
            ))}
          </div>
          {/* Camada 2: grade infinita (linhas centradas na borda dos quadrados). */}
          {cellPx && grid.show && CELL * view.z >= 8 && (
            <div className={styles.gridOverlay} aria-hidden="true" style={{ backgroundSize: `${CELL * view.z}px ${CELL * view.z}px`, backgroundPosition: `${view.x - 0.5}px ${view.y - 0.5}px` }} />
          )}
          {/* Camada 3: objetos, fichas e avisos. */}
          <div ref={board} className={cx(styles.board, styles.boardTop)} style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.z})` }}>
            {objects.map((t) => (
              <button
                key={t.id}
                type="button"
                className={cx(styles.object, canMove(t) && styles.movable, dragging === t.id && styles.dragging, t.hidden && styles.hidden)}
                aria-label={t.label}
                title={t.label}
                {...tokenProps(t)}
              >
                <TokenFace look={t} px={tokenPx(t)} />
              </button>
            ))}

            {fichas.map((t) => {
              const c = t.character_id ? byChar.get(t.character_id) : undefined;
              const movable = canMove(t);
              const note = isMaster ? data.notes[t.id] : undefined;
              const hp = note?.hp_max ? Math.max(0, Math.min(1, (note.hp ?? note.hp_max) / note.hp_max)) : null;
              const px = tokenPx(t);
              return (
                <button
                  key={t.id}
                  type="button"
                  className={cx(
                    styles.token,
                    movable && styles.movable,
                    dragging === t.id && styles.dragging,
                    c?.owner_id === meId && styles.mine,
                    t.hidden && styles.hidden,
                    activeTokenId === t.id && styles.activeTurn,
                  )}
                  aria-label={`${t.label}${t.hidden ? " (escondida)" : ""}${movable ? ", arraste para mover (setas também)" : ""}`}
                  title={t.label}
                  {...tokenProps(t)}
                >
                  <TokenFace look={t} px={px} portrait={c?.portrait_url} />
                  {hp !== null && (
                    <span className={styles.hp} style={{ height: Math.max(3, Math.round(px * 0.09)) }} aria-label={`Vida ${note!.hp ?? note!.hp_max} de ${note!.hp_max}`}>
                      <span style={{ width: `${hp * 100}%` }} data-low={hp <= 0.3 ? "" : undefined} />
                    </span>
                  )}
                  <span className={styles.label}>{t.label}</span>
                </button>
              );
            })}

            {pings
              .filter((p) => p.sceneId === scene.id)
              .map((p) => (
                <span
                  key={p.id}
                  className={styles.ping}
                  style={{
                    left: p.x * CELL,
                    top: p.y * CELL,
                    ["--ping" as string]: p.color,
                  }}
                  aria-hidden="true"
                />
              ))}
          </div>
        </ContextMenu.Trigger>
        <ContextMenu.Popup>
          {ctxToken?.kind === "mapa" ? (
            <>
              {[
                ["Aumentar 10%", 1.1],
                ["Diminuir 10%", 1 / 1.1],
                ["Dobrar o tamanho", 2],
                ["Metade do tamanho", 0.5],
              ].map(([label, k]) => (
                <Menu.Item
                  key={label as string}
                  icon={(k as number) > 1 ? "plus" : "minus"}
                  onClick={() =>
                    void rpc("set_map_tile", {
                      p_token: ctxToken.id,
                      p_x: ctxToken.x,
                      p_y: ctxToken.y,
                      p_w: Math.max(1, (ctxToken.w ?? 20) * (k as number)),
                      p_h: ctxToken.h ? ctxToken.h * (k as number) : null,
                    })
                  }
                >
                  {label as string}
                </Menu.Item>
              ))}
              <Menu.Item
                icon="copy"
                onClick={() =>
                  void rpc("add_map_token", {
                    p_scene: scene.id,
                    p_label: "Mapa",
                    p_color: "#9b9ba5",
                    p_image: ctxToken.image_url,
                    p_kind: "mapa",
                    p_size: 1,
                    p_x: ctxToken.x + (ctxToken.w ?? 20),
                    p_y: ctxToken.y,
                    p_hidden: false,
                    p_icon: null,
                    p_w: ctxToken.w ?? 20,
                  })
                }
              >
                Duplicar ao lado
              </Menu.Item>
              <Menu.Separator />
              <Menu.Item icon="trash" tone="danger" onClick={() => void rpc("remove_map_token", { p_token: ctxToken.id })}>
                Tirar esta imagem do mapa
              </Menu.Item>
            </>
          ) : ctxToken ? (
            <>
              {ctxChar && (
                <>
                  <Menu.Item icon="sheet" onClick={() => onOpenSheet(ctxChar.id)}>
                    Abrir a ficha de {ctxChar.name}
                  </Menu.Item>
                  <Menu.Item icon="pin" onClick={() => onPinSheet(ctxChar.id)}>
                    Fixar a ficha de {ctxChar.name} na mesa
                  </Menu.Item>
                  {onRollAs && (isMaster || ctxChar.owner_id === meId) && (
                    <Menu.Item icon="dice" onClick={() => onRollAs({ id: ctxChar.id, name: ctxChar.name })}>
                      Rolar dados com {ctxChar.name}
                    </Menu.Item>
                  )}
                  {onSpeakAs && (
                    <Menu.Item icon="chat" onClick={() => onSpeakAs({ id: ctxChar.id, name: ctxChar.name })}>
                      Falar como {ctxChar.name}
                    </Menu.Item>
                  )}
                </>
              )}
              {onAddToCombat && ctxToken.kind !== "objeto" && (
                <Menu.Item icon="sword" onClick={() => onAddToCombat(ctxToken)}>
                  Pôr no combate
                </Menu.Item>
              )}
              <Menu.Item
                icon="bell"
                onClick={() =>
                  ping({
                    x: ctxToken.x,
                    y: ctxToken.y,
                    color: myColor,
                    sceneId: scene.id,
                  })
                }
              >
                Chamar atenção aqui
              </Menu.Item>
              {isMaster && (
                <>
                  <Menu.Separator />
                  <Menu.Item icon="pencil" onClick={() => onEditToken(ctxToken)}>
                    Editar token…
                  </Menu.Item>
                  <Menu.Item icon="book" onClick={() => onNotes(ctxToken)}>
                    {ctxToken.character_id ? "Notas…" : "Notas e vida…"}
                  </Menu.Item>
                  {!ctxToken.character_id && ctxToken.kind === "ficha" && onCreateSheet && (
                    <Menu.Item icon="sheet" onClick={() => onCreateSheet(ctxToken)}>
                      Criar ficha para {ctxToken.label}
                    </Menu.Item>
                  )}
                  <Menu.Item
                    icon={ctxToken.hidden ? "eye" : "eyeOff"}
                    onClick={() =>
                      void rpc("update_map_token", {
                        p_token: ctxToken.id,
                        p_label: ctxToken.label,
                        p_color: ctxToken.color,
                        p_image: ctxToken.image_url,
                        p_size: ctxToken.size,
                        p_hidden: !ctxToken.hidden,
                        p_icon: ctxToken.icon,
                      })
                    }
                  >
                    {ctxToken.hidden ? "Mostrar aos jogadores" : "Esconder dos jogadores"}
                  </Menu.Item>
                  {!ctxToken.character_id && (
                    <Menu.Item
                      icon="copy"
                      onClick={() =>
                        void rpc<string>("add_map_token", {
                          p_scene: scene.id,
                          p_label: ctxToken.label,
                          p_color: ctxToken.color,
                          p_image: ctxToken.image_url,
                          p_kind: ctxToken.kind,
                          p_size: ctxToken.size,
                          p_x: ctxToken.x + 1,
                          p_y: ctxToken.y,
                          p_hidden: ctxToken.hidden,
                          p_icon: ctxToken.icon,
                        }).then((r) => {
                          if (r.data)
                            void rpc("style_map_token", { p_token: r.data, p_fill: ctxToken.fill, p_icon_color: ctxToken.icon_color, p_icon_fill: ctxToken.icon_fill, p_border: ctxToken.border });
                        })
                      }
                    >
                      Duplicar
                    </Menu.Item>
                  )}
                  {ctxToken.kind === "objeto" && (
                    <>
                      <Menu.Item icon="back" onClick={() => void rpc("rotate_map_token", { p_token: ctxToken.id, p_rotation: ctxToken.rotation - 45 })}>
                        Girar para a esquerda (45°)
                      </Menu.Item>
                      <Menu.Item icon="reply" onClick={() => void rpc("rotate_map_token", { p_token: ctxToken.id, p_rotation: ctxToken.rotation + 45 })}>
                        Girar para a direita (45°)
                      </Menu.Item>
                    </>
                  )}
                  {!ctxToken.character_id && (
                    <Menu.Item
                      icon="bookmark"
                      onClick={() =>
                        void rpc("save_token_preset", {
                          p_token: ctxToken.id,
                        }).then((r) => !("error" in r) && toast.success(`${ctxToken.label} salva na biblioteca`))
                      }
                    >
                      Salvar na biblioteca
                    </Menu.Item>
                  )}
                  <Menu.Separator />
                  <Menu.Item icon="trash" tone="danger" onClick={() => void rpc("remove_map_token", { p_token: ctxToken.id })}>
                    Tirar do mapa
                  </Menu.Item>
                </>
              )}
            </>
          ) : ctx?.kind === "map" ? (
            <>
              <Menu.Item
                icon="bell"
                onClick={() =>
                  ping({
                    x: ctx.x,
                    y: ctx.y,
                    color: myColor,
                    sceneId: scene.id,
                  })
                }
              >
                Chamar atenção aqui
              </Menu.Item>
              {isMaster && (
                <>
                  <Menu.Item icon="plus" onClick={() => onAddHere(ctx.x, ctx.y)}>
                    Pôr ficha aqui…
                  </Menu.Item>
                  <Menu.Item
                    icon="users"
                    onClick={() =>
                      void rpc<number>("add_character_tokens", {
                        p_scene: scene.id,
                        p_x: ctx.x,
                        p_y: ctx.y,
                      }).then((r) => r.data === 0 && toast.info("Todos os personagens já estão nesta cena."))
                    }
                  >
                    Pôr todos os personagens aqui
                  </Menu.Item>
                  {characters.filter((c) => !sceneTokens.some((t) => t.character_id === c.id)).length > 0 && (
                    <Menu.Group label="Pôr só um personagem aqui">
                      {characters
                        .filter((c) => !sceneTokens.some((t) => t.character_id === c.id))
                        .slice(0, 10)
                        .map((c) => (
                          <Menu.Item
                            key={c.id}
                            icon={c.kind === "npc" ? "skull" : "person"}
                            onClick={() => void rpc("add_character_token", { p_scene: scene.id, p_character: c.id, p_x: ctx.x, p_y: ctx.y })}
                          >
                            {c.name}
                          </Menu.Item>
                        ))}
                    </Menu.Group>
                  )}
                  {data.presets.length > 0 && (
                    <Menu.Group label="Da biblioteca">
                      {data.presets.slice(0, 6).map((p) => (
                        <PresetItem key={p.id} preset={p} onPick={() => void addPreset(rpc, scene.id, p, ctx.x, ctx.y)} />
                      ))}
                    </Menu.Group>
                  )}
                </>
              )}
              {isMaster && grid.cell && (
                <Menu.Item
                  icon="grid"
                  onClick={() => {
                    for (const t of data.tokens.filter((x) => x.scene_id === scene.id)) {
                      const p = snap(t, { x: t.x, y: t.y }, false);
                      if (Math.abs(p.x - t.x) > 1e-4 || Math.abs(p.y - t.y) > 1e-4) {
                        moveLocal(t.id, p.x, p.y);
                        void drop(t.id, p.x, p.y);
                      }
                    }
                  }}
                >
                  Encaixar todas na grade
                </Menu.Item>
              )}
              <Menu.Separator />
              <Menu.Item icon="fullscreen" onClick={fit}>
                Encaixar o mapa na tela
              </Menu.Item>
            </>
          ) : null}
        </ContextMenu.Popup>
      </ContextMenu.Root>

      {zoomHost ? createPortal(zoomEl, zoomHost) : zoomEl}
    </div>
  );
}

function PresetItem({ preset, onPick }: { preset: TokenPreset; onPick: () => void }) {
  return (
    <Menu.Item icon={preset.kind === "objeto" ? "box" : "plus"} onClick={onPick}>
      {preset.label}
    </Menu.Item>
  );
}

/** Põe uma ficha da biblioteca na cena (com as notas e a vida cheia). */
export async function addPreset(rpc: MapApi["rpc"], sceneId: string, p: TokenPreset, x: number, y: number) {
  const r = await rpc<string>("add_map_token", {
    p_scene: sceneId,
    p_label: p.label,
    p_color: p.color,
    p_image: p.image_url,
    p_kind: p.kind,
    p_size: p.size,
    p_x: x,
    p_y: y,
    p_hidden: false,
    p_icon: p.icon,
  });
  if ("data" in r && r.data && (p.fill || p.icon_color || p.icon_fill || p.border))
    await rpc("style_map_token", { p_token: r.data, p_fill: p.fill, p_icon_color: p.icon_color, p_icon_fill: p.icon_fill, p_border: p.border });
  if ("data" in r && r.data && (p.notes || p.hp_max))
    await rpc("set_token_notes", {
      p_token: r.data,
      p_notes: p.notes,
      p_hp: p.hp_max,
      p_hp_max: p.hp_max,
    });
}
