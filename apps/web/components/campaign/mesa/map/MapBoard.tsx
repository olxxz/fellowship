"use client";

import type { Character, MapScene, MapToken, TokenPreset } from "@fellowship/db";
import { ContextMenu, Icon, IconButton, Menu, Modal, Popover, cx, toast } from "@fellowship/ui";
import { ConditionBadges, ConditionPicker } from "@/components/conditions/Conditions";
import { getBrowserClient } from "@/lib/supabase/client";
import { TokenFace } from "./TokenFace";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { isTyping } from "@/lib/hotkeys";
import { fogCovers, type Pt } from "@/lib/map/geometry";
import { prepareImage, prepareObjectImage, uploadPublic } from "@/lib/upload";
import { MapLayer } from "./MapLayer";
import { MapToolButtons, ToolOptionsBar, useMapTools } from "./MapTools";
import { TokenHp } from "./TokenHp";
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
 * Tabuleiro do mapa: ocupa o palco inteiro. Roda do mouse ou pinça dão zoom; arrastar move a vista (em qualquer
 * lugar, inclusive sobre fichas). Para mover uma ficha: toque nela (fica selecionada) e então arraste. Assim ninguém
 * move uma ficha sem querer ao passear pelo mapa. Dois toques abrem a ficha. O mestre move qualquer ficha; o jogador,
 * as dos personagens dele. Alt+clique chama atenção num ponto. Ajustando as imagens do mapa (mestre), a imagem
 * selecionada ganha uma moldura com alças nos quatro cantos e uma barrinha (menor, maior, duplicar, tirar).
 * Soltar uma imagem sobre uma ficha troca a imagem dela; no mapa, cria uma ficha ali (mestre).
 */
export function MapBoard({
  api,
  scene,
  grid,
  characters,
  meId,
  myName = "",
  myColor,
  isMaster,
  canDraw = false,
  uploadFolder,
  onOpenSheet,
  onPinSheet,
  onSpeakAs,
  onRollAs,
  onSelectToken,
  onEditToken,
  onNotes,
  onAddHere,
  zoomHost,
  activeTokenId,
  onAddToCombat,
  editTiles = false,
  onCreateSheet,
  onEditTiles,
}: {
  api: MapApi;
  scene: MapScene;
  grid: GridSpec;
  characters: Character[];
  meId: string;
  /** Nome que aparece na régua para os outros. */
  myName?: string;
  myColor: string;
  isMaster: boolean;
  /** Pode desenhar e marcar áreas (mestre e jogadores; quem só assiste usa a régua). */
  canDraw?: boolean;
  uploadFolder: string;
  onOpenSheet: (characterId: string) => void;
  onPinSheet: (characterId: string) => void;
  /** Mestre: falar no ingame como este personagem. */
  onSpeakAs?: (c: { id: string; name: string }) => void;
  /** Rolar dados com este personagem (mestre: qualquer um; jogador: o dele). */
  onRollAs?: (c: { id: string; name: string }) => void;
  /** A ficha (token) selecionada mudou (null: nenhuma). O mestre passa a agir como ela. */
  onSelectToken?: (token: MapToken | null) => void;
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
  /** Mestre: entrar no modo de ajustar as imagens do mapa (pelo menu do clique direito). */
  onEditTiles?: () => void;
}) {
  const { data, pings, rpc, ping, dragRef, moveLocal } = api;
  const viewport = useRef<HTMLDivElement>(null);
  const floor = useRef<HTMLDivElement>(null);
  const board = useRef<HTMLDivElement>(null);
  // Fichas do próprio jogador numa cena com névoa: por cima da camada da névoa, que cobriria até as dele.
  const boardMine = useRef<HTMLDivElement>(null);
  const gridEl = useRef<HTMLDivElement>(null);
  const zoomLabel = useRef<HTMLSpanElement>(null);
  // Proporção (altura/largura) de cada imagem de mapa, lida ao carregar.
  const [aspects, setAspects] = useState<Record<string, number>>({});
  /*
   * A vista (deslocamento e zoom) não passa pelo React: arrastar e dar zoom mudam só o transform das camadas, uma vez
   * por quadro (paint). Assim as fichas e as imagens não são redesenhadas pelo React a cada movimento do dedo. O que
   * fica em tela fora das camadas (moldura e barrinha do selecionado) acompanha por variáveis CSS (--vx, --vy, --z);
   * `settled` é a vista de quando o gesto para, para as poucas decisões que dependem dela (barrinha em cima ou embaixo).
   */
  const viewRef = useRef<View>({ x: 0, y: 0, z: 1 });
  const [settled, setSettled] = useState<View>(viewRef.current);
  const frame = useRef(0);
  const settleTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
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
  // Selecionada: a ficha (para mover) ou, ajustando as imagens, a peça de mapa.
  const [selected, setSelected] = useState<string | null>(null);
  // Avisa a Mesa da seleção (o cartão do personagem segue a ficha selecionada). Só quando muda a ficha escolhida.
  const onSelectRef = useRef(onSelectToken);
  useEffect(() => {
    onSelectRef.current = onSelectToken;
  });
  useEffect(() => {
    onSelectRef.current?.(selected ? (data.tokens.find((t) => t.id === selected) ?? null) : null);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- só a troca de seleção importa (não cada movimento)
  }, [selected]);
  // Toque em andamento no fundo (ou sobre uma ficha não selecionada): se não andar, vira um toque que seleciona.
  const press = useRef<{ id: number; x: number; y: number; target: string | null; moved: boolean; multi: boolean } | null>(null);
  const lastTap = useRef<{ id: string; t: number } | null>(null);
  // Arrasto de uma ficha selecionada (começa só depois de andar uns pixels: um toque não a empurra). Enquanto arrasta,
  // só o elemento dela anda (style direto); os dados mudam uma vez, ao soltar.
  const tokenDrag = useRef<{ id: string; el: HTMLElement; x0: number; y0: number; dx: number; dy: number; started: boolean } | null>(null);
  // Toque que está usando uma ferramenta (régua, desenho…); espaço apertado: arrastar move a vista com qualquer uma.
  const toolPointer = useRef<number | null>(null);
  const spaceDown = useRef(false);
  // Camada PixiJS (desenhos, névoa, réguas). Carrega depois do mapa; sem WebGL, o mapa segue sem ela.
  const layerHost = useRef<HTMLDivElement>(null);
  const layerRef = useRef<MapLayer | null>(null);
  const [layer, setLayer] = useState<MapLayer | null>(null);
  const [layerFailed, setLayerFailed] = useState(false);

  const byChar = new Map(characters.map((c) => [c.id, c]));
  const sceneTokens = data.tokens.filter((t) => t.scene_id === scene.id);
  const tiles = sceneTokens.filter((t) => t.kind === "mapa");
  const sceneDrawings = useMemo(() => data.drawings.filter((d) => d.scene_id === scene.id), [data.drawings, scene.id]);
  const sceneFog = useMemo(() => data.fog.filter((f) => f.scene_id === scene.id), [data.fog, scene.id]);
  const sceneWalls = useMemo(() => data.walls.filter((w) => w.scene_id === scene.id), [data.walls, scene.id]);
  const sceneLights = useMemo(() => data.lights.filter((l) => l.scene_id === scene.id), [data.lights, scene.id]);
  // Paredes, portas e luzes (de mapas importados): o mestre vê enquanto ajusta a cena, e ali abre e fecha as portas.
  const showStructure = isMaster && editTiles;
  // Jogador com névoa na cena: as fichas e objetos debaixo dela não aparecem (as do próprio jogador, sempre).
  const fogged = useMemo(() => {
    const out = new Set<string>();
    if (isMaster || !scene.fog) return out;
    for (const t of data.tokens) {
      if (t.scene_id !== scene.id || t.kind === "mapa") continue;
      if (t.character_id && characters.some((c) => c.id === t.character_id && c.owner_id === meId)) continue;
      if (fogCovers(sceneFog, [t.x, t.y])) out.add(t.id);
    }
    return out;
  }, [isMaster, scene.fog, scene.id, data.tokens, sceneFog, characters, meId]);
  // Cena antiga (posições 0–1) ainda não convertida: mostra convertido usando a proporção da primeira imagem.
  const legacyAspect = scene.legacy_cols && tiles[0] ? aspects[tiles[0].id] : undefined;
  const tokens = sceneTokens
    .filter((t) => t.kind !== "mapa" && !fogged.has(t.id))
    .map((t) => (scene.legacy_cols && legacyAspect ? { ...t, x: t.x * scene.legacy_cols, y: t.y * scene.legacy_cols * legacyAspect } : t));
  const objects = tokens.filter((t) => t.kind === "objeto");
  const fichas = tokens.filter((t) => t.kind === "ficha");
  const overFog = (t: MapToken) => !isMaster && scene.fog && !!t.character_id && byChar.get(t.character_id)?.owner_id === meId;
  const tileH = (t: MapToken) => t.h ?? (t.w ?? 20) * (aspects[t.id] ?? 0.625);

  const selectedTile = selected ? tiles.find((t) => t.id === selected) : undefined;
  const selectedToken = selected ? tokens.find((t) => t.id === selected) : undefined;

  const cellPx = grid.cell ? CELL : null;
  const tokenPx = (t: MapToken) => CELL * t.size;

  // O mestre termina a conversão da cena antiga assim que sabe a proporção da imagem.
  const converting = useRef<string | null>(null);
  useEffect(() => {
    if (!isMaster || !scene.legacy_cols || !legacyAspect || converting.current === scene.id) return;
    converting.current = scene.id;
    void rpc("convert_legacy_scene", { p_scene: scene.id, p_aspect: legacyAspect });
  }, [isMaster, scene.id, scene.legacy_cols, legacyAspect, rpc]);

  /** Escreve a vista atual nas camadas (transform), no pontilhado, na grade e na porcentagem do zoom. */
  const paint = useCallback(() => {
    frame.current = 0;
    const vp = viewport.current;
    if (!vp) return;
    const v = viewRef.current;
    const transform = `translate(${v.x}px, ${v.y}px) scale(${v.z})`;
    if (floor.current) floor.current.style.transform = transform;
    if (board.current) board.current.style.transform = transform;
    if (boardMine.current) boardMine.current.style.transform = transform;
    const cell = `${CELL * v.z}px ${CELL * v.z}px`;
    vp.style.setProperty("--z", String(v.z));
    vp.style.setProperty("--vx", `${v.x}px`);
    vp.style.setProperty("--vy", `${v.y}px`);
    vp.style.backgroundSize = cell;
    vp.style.backgroundPosition = `${v.x}px ${v.y}px`;
    const g = gridEl.current;
    if (g) {
      // Muito afastado a grade vira um borrão: some.
      g.style.display = CELL * v.z >= 8 ? "" : "none";
      g.style.backgroundSize = cell;
      g.style.backgroundPosition = `${v.x - 0.5}px ${v.y - 0.5}px`;
    }
    if (zoomLabel.current) zoomLabel.current.textContent = `${Math.round(v.z * 100)}%`;
    // A camada PixiJS acompanha no mesmo quadro (sem ficar um quadro atrás das fichas).
    const l = layerRef.current;
    if (l) {
      l.setView(v);
      l.renderNow();
    }
  }, []);

  /** O gesto parou: as camadas voltam a ser desenhadas nítidas no zoom novo, e o React fica sabendo da vista. */
  const settle = useCallback(() => {
    clearTimeout(settleTimer.current);
    const vp = viewport.current;
    if (!vp) return;
    delete vp.dataset.moving;
    const v = viewRef.current;
    const r = vp.getBoundingClientRect();
    lastCenter = { x: (r.width / 2 - v.x) / (CELL * v.z), y: (r.height / 2 - v.y) / (CELL * v.z) };
    setSettled(v);
  }, []);

  /** Durante o gesto: muda a vista e pinta no próximo quadro (vários eventos no mesmo quadro viram uma pintura só). */
  const moveView = useCallback(
    (next: (v: View) => View) => {
      viewRef.current = next(viewRef.current);
      // Enquanto mexe, as camadas viram uma imagem só que o navegador só desloca e escala (sem redesenhar).
      if (viewport.current) viewport.current.dataset.moving = "";
      frame.current ||= requestAnimationFrame(paint);
      clearTimeout(settleTimer.current);
      settleTimer.current = setTimeout(settle, 160);
    },
    [paint, settle],
  );

  /** Vista nova de uma vez (encaixar): pinta já, sem esperar o próximo quadro. */
  const setView = useCallback(
    (v: View) => {
      viewRef.current = v;
      cancelAnimationFrame(frame.current);
      paint();
      settle();
    },
    [paint, settle],
  );

  // A cada renderização (camada nova, grade ligada, zoom em outro lugar), a vista volta a ser escrita no que mudou.
  useLayoutEffect(paint);
  useEffect(
    () => () => {
      cancelAnimationFrame(frame.current);
      clearTimeout(settleTimer.current);
    },
    [],
  );

  // Cria a camada PixiJS uma vez (a biblioteca baixa só agora) e a desfaz ao sair do mapa.
  useEffect(() => {
    const host = layerHost.current;
    if (!host) return;
    let alive = true;
    let made: MapLayer | null = null;
    MapLayer.create(host, CELL).then(
      (l) => {
        if (!alive) return l.destroy();
        made = l;
        layerRef.current = l;
        l.setView(viewRef.current);
        setLayer(l);
      },
      (err: unknown) => {
        console.error("Camada do mapa", err);
        if (alive) setLayerFailed(true);
      },
    );
    return () => {
      alive = false;
      made?.destroy();
      layerRef.current = null;
    };
  }, []);

  // Desenhos e névoa da cena vão para a camada quando mudam.
  useEffect(() => {
    if (!layer) return;
    layer.setDrawings(sceneDrawings);
    layer.setFog(scene.fog, sceneFog, isMaster);
    layer.setStructure(sceneWalls, sceneLights, showStructure);
    layer.render();
  }, [layer, sceneDrawings, sceneFog, scene.fog, isMaster, sceneWalls, sceneLights, showStructure]);

  const tokensRef = useRef(tokens);
  useEffect(() => {
    tokensRef.current = tokens;
  });
  const tools = useMapTools({
    api,
    scene,
    isMaster,
    canDraw,
    meId,
    myName,
    myColor,
    snapToGrid: !!grid.cell,
    zoom: useCallback(() => viewRef.current.z, []),
    layer,
    tokenCenter: useCallback((id: string): Pt | null => {
      const t = tokensRef.current.find((x) => x.id === id);
      return t ? [t.x, t.y] : null;
    }, []),
  });
  const toolActive = tools.tool !== "mover";

  // Espaço apertado: com qualquer ferramenta, arrastar move a vista (como nos editores de imagem).
  useEffect(() => {
    if (!toolActive) return;
    const vp = viewport.current;
    const set = (on: boolean) => {
      spaceDown.current = on;
      if (!vp) return;
      if (on) vp.dataset.space = "";
      else delete vp.dataset.space;
    };
    const down = (e: KeyboardEvent) => {
      if (e.code !== "Space" || isTyping(e) || e.repeat) return;
      e.preventDefault();
      set(true);
    };
    const up = (e: KeyboardEvent) => e.code === "Space" && set(false);
    const blur = () => set(false);
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", blur);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", blur);
      set(false);
    };
  }, [toolActive]);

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
    // Pouca coisa (uma ficha só, ou o jogador vendo só a dele sob a névoa): mostra ao menos 16×9 quadrados em volta.
    const padX = Math.max(0, 16 - (maxX - minX)) / 2;
    const padY = Math.max(0, 9 - (maxY - minY)) / 2;
    [minX, maxX, minY, maxY] = [minX - padX, maxX + padX, minY - padY, maxY + padY];
    const w = (maxX - minX) * CELL;
    const h = (maxY - minY) * CELL;
    const z = Math.min(MAX_Z, Math.max(MIN_Z, Math.min(r.width / w, r.height / h) * 0.92));
    setView({ z, x: (r.width - w * z) / 2 - minX * CELL * z, y: (r.height - h * z) / 2 - minY * CELL * z });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tiles.length, tokens.length, aspects, scene.id, setView]);

  // Encaixa ao abrir a cena e de novo quando as imagens carregam (antes disso a altura delas é desconhecida).
  const ready = tiles.every((t) => t.h || aspects[t.id]);
  useLayoutEffect(() => {
    const key = `${scene.id}:${ready}`;
    if (fitted.current === key) return;
    fitted.current = key;
    fit();
  }, [scene.id, ready, fit]);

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

  const zoomAt = useCallback(
    (factor: number, cx: number, cy: number) =>
      moveView((v) => {
        const z = Math.min(MAX_Z, Math.max(MIN_Z, v.z * factor));
        const k = z / v.z;
        return { z, x: cx - (cx - v.x) * k, y: cy - (cy - v.y) * k };
      }),
    [moveView],
  );

  function zoomCenter(factor: number) {
    const r = viewport.current!.getBoundingClientRect();
    zoomAt(factor, r.width / 2, r.height / 2);
  }

  // Roda do mouse: zoom em volta do cursor (precisa de ouvinte não passivo para impedir a rolagem da página).
  useEffect(() => {
    const vp = viewport.current;
    if (!vp) return;
    // Trackpad: dois dedos movem a vista e a pinça (ctrlKey) dá zoom. Roda do mouse: zoom.
    let trackpadUntil = 0;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = vp.getBoundingClientRect();
      const legacy = (e as WheelEvent & { wheelDeltaY?: number }).wheelDeltaY;
      const now = performance.now();
      const looksTrackpad = e.deltaX !== 0 || (legacy ? legacy === -3 * e.deltaY && Math.abs(legacy) % 120 !== 0 : e.deltaMode === 0 && !Number.isInteger(e.deltaY));
      if (looksTrackpad) trackpadUntil = now + 400;
      if (!e.ctrlKey && (looksTrackpad || now < trackpadUntil)) {
        moveView((v) => ({ ...v, x: v.x - e.deltaX, y: v.y - e.deltaY }));
        return;
      }
      const delta = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
      zoomAt(Math.exp(-delta * (e.ctrlKey ? 0.01 : 0.0015)), e.clientX - r.left, e.clientY - r.top);
    };
    vp.addEventListener("wheel", onWheel, { passive: false });
    return () => vp.removeEventListener("wheel", onWheel);
  }, [moveView, zoomAt]);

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

  /** Põe o elemento de uma ficha/peça numa posição (em quadrados) sem passar pelo React, durante o arrasto. */
  function place(el: HTMLElement, x: number, y: number) {
    el.style.left = `${x * CELL}px`;
    el.style.top = `${y * CELL}px`;
  }

  /**
   * Fim do arrasto: a posição final vai para os dados (o React escreve o style). Se ela for igual à de antes (voltou
   * ao lugar), o React não escreve nada e o elemento ficaria onde o dedo soltou: põe no lugar à mão.
   */
  function settlePlace(el: HTMLElement, t: MapToken, x: number, y: number) {
    if (x === t.x && y === t.y) place(el, x, y);
    else moveLocal(t.id, x, y);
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

  // Condições: do personagem (o dono ou o mestre), ou do token avulso (o mestre).
  const canConditions = (t: MapToken) => t.kind === "ficha" && (isMaster || (!!t.character_id && byChar.get(t.character_id)?.owner_id === meId));
  const [condFor, setCondFor] = useState<string | null>(null);
  async function setConditions(t: MapToken, next: string[]) {
    // Na hora, em todos os tokens do mesmo personagem (o banco faz o mesmo e o tempo real confirma).
    api.patch((d) => ({ ...d, tokens: d.tokens.map((x) => (x.id === t.id || (t.character_id && x.character_id === t.character_id) ? { ...x, condicoes: next } : x)) }));
    const { error } = await getBrowserClient().rpc("set_token_conditions", { p_token: t.id, p_conditions: next });
    if (error) {
      toast.error("Não foi possível mudar as condições.");
      void api.reload();
    }
  }

  async function drop(id: string, x: number, y: number) {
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
    if (e.altKey && e.button === 0 && !toolActive) {
      const p = toMap(e.clientX, e.clientY);
      ping({ ...p, color: myColor, sceneId: scene.id });
      return;
    }
    // Botão do meio: move a vista (sem a rolagem automática do navegador).
    if (e.button === 1) e.preventDefault();
    const first = pointers.current.size === 0;
    viewport.current!.setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    // Com uma ferramenta, o primeiro toque (botão esquerdo, sem espaço) é dela.
    if (toolActive && first && e.button === 0 && !spaceDown.current) {
      const target = (e.target as HTMLElement).closest<HTMLElement>("[data-token-id]")?.dataset.tokenId ?? null;
      const p = toMap(e.clientX, e.clientY);
      if (tools.down([p.x, p.y], { altKey: e.altKey, tokenId: target })) {
        toolPointer.current = e.pointerId;
        return;
      }
    }
    // Segundo dedo durante uma ferramenta: vira pinça (o traço pela metade é desfeito).
    if (toolPointer.current !== null) {
      tools.cancel();
      toolPointer.current = null;
    }
    if (pointers.current.size === 1) {
      const target = (e.target as HTMLElement).closest<HTMLElement>("[data-token-id]")?.dataset.tokenId ?? null;
      press.current = { id: e.pointerId, x: e.clientX, y: e.clientY, target, moved: false, multi: false };
    } else if (press.current) press.current.multi = true;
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
    if (!prev) {
      // Mouse passando sem apertar: o anel da borracha e do pincel acompanha.
      if (toolActive && e.pointerType === "mouse") {
        const p = toMap(e.clientX, e.clientY);
        tools.move([p.x, p.y], e);
      }
      return;
    }
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (toolPointer.current === e.pointerId) {
      const p = toMap(e.clientX, e.clientY);
      tools.move([p.x, p.y], e);
      return;
    }
    const pr = press.current;
    if (pr && pr.id === e.pointerId && !pr.moved && Math.hypot(e.clientX - pr.x, e.clientY - pr.y) > 6) pr.moved = true;
    if (pointers.current.size === 2 && gesture.current) {
      const [a, b] = [...pointers.current.values()] as [{ x: number; y: number }, { x: number; y: number }];
      const g = gesture.current;
      const r = viewport.current!.getBoundingClientRect();
      const z = Math.min(MAX_Z, Math.max(MIN_Z, (g.z * Math.hypot(a.x - b.x, a.y - b.y)) / g.dist));
      const mid = { x: (a.x + b.x) / 2 - r.left, y: (a.y + b.y) / 2 - r.top };
      const k = z / g.view.z;
      moveView(() => ({
        z,
        x: mid.x - (g.mid.x - g.view.x) * k,
        y: mid.y - (g.mid.y - g.view.y) * k,
      }));
      return;
    }
    const dx = e.clientX - prev.x;
    const dy = e.clientY - prev.y;
    if (dx || dy) moveView((v) => ({ ...v, x: v.x + dx, y: v.y + dy }));
  }

  function onBackgroundUp(e: React.PointerEvent) {
    if (toolPointer.current === e.pointerId) {
      toolPointer.current = null;
      if (e.type === "pointerup") tools.up();
      else tools.cancel();
    }
    const pr = press.current;
    if (pr && pr.id === e.pointerId) {
      press.current = null;
      if (!pr.moved && !pr.multi && e.type === "pointerup") tap(pr.target);
    }
    pointers.current.delete(e.pointerId);
    if (pointers.current.size < 2) gesture.current = null;
    if (pointers.current.size === 0) setPanning(false);
  }

  /** Toque (sem arrastar): seleciona a ficha ou a peça tocada; no fundo, tira a seleção. Dois toques abrem a ficha. */
  function tap(id: string | null) {
    const t = id ? data.tokens.find((x) => x.id === id) : undefined;
    if (t?.kind === "mapa" && !editTiles) id = null;
    const now = performance.now();
    if (t && t.kind !== "mapa" && lastTap.current?.id === t.id && now - lastTap.current.t < 380) {
      lastTap.current = null;
      if (t.character_id) onOpenSheet(t.character_id);
      else if (isMaster) onNotes(t);
      return;
    }
    lastTap.current = id ? { id, t: now } : null;
    setSelected(id);
  }

  // Saiu do ajuste das imagens: a peça deixa de estar selecionada. Entrou com uma imagem só: já vem selecionada.
  const [wasEditing, setWasEditing] = useState(editTiles);
  if (wasEditing !== editTiles) {
    setWasEditing(editTiles);
    const cur = selected ? data.tokens.find((x) => x.id === selected) : undefined;
    if (!editTiles && cur?.kind === "mapa") setSelected(null);
    if (editTiles && tiles.length === 1) setSelected(tiles[0]!.id);
  }

  // Esc tira a seleção.
  useEffect(() => {
    if (!selected) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setSelected(null);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selected]);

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
  const tileStart = useRef<{ id: string; el: HTMLElement; cx: number; cy: number; px: number; py: number; x: number; y: number; started: boolean } | null>(null);
  function tileDrag(t: MapToken) {
    return {
      onPointerDown: (e: React.PointerEvent) => {
        // Peça não selecionada: o toque é do fundo (move a vista; um toque sem arrastar seleciona a peça).
        if (e.button !== 0 || selected !== t.id || toolActive) return;
        e.stopPropagation();
        e.currentTarget.setPointerCapture(e.pointerId);
        const p = toMap(e.clientX, e.clientY);
        tileStart.current = { id: t.id, el: e.currentTarget as HTMLElement, cx: e.clientX, cy: e.clientY, px: p.x, py: p.y, x: t.x, y: t.y, started: false };
      },
      onPointerMove: (e: React.PointerEvent) => {
        const start = tileStart.current;
        if (!start || start.id !== t.id) return;
        if (!start.started) {
          if (Math.hypot(e.clientX - start.cx, e.clientY - start.cy) < 4) return;
          start.started = true;
          dragRef.current = t.id;
          setDragging(t.id);
        }
        const p = toMap(e.clientX, e.clientY);
        place(start.el, start.x + p.x - start.px, start.y + p.y - start.py);
      },
      onPointerUp: (e: React.PointerEvent) => {
        const start = tileStart.current;
        tileStart.current = null;
        if (!start || start.id !== t.id || !start.started) return;
        const p = toMap(e.clientX, e.clientY);
        let x = start.x + p.x - start.px;
        let y = start.y + p.y - start.py;
        if (!e.altKey) {
          const fx = start.x - Math.floor(start.x);
          const fy = start.y - Math.floor(start.y);
          x = Math.round(x - fx) + fx;
          y = Math.round(y - fy) + fy;
        }
        settlePlace(start.el, t, x, y);
        dragRef.current = null;
        setDragging(null);
        void rpc("set_map_tile", { p_token: t.id, p_x: x, p_y: y, p_w: t.w ?? 20, p_h: t.h ?? null });
      },
    };
  }

  /**
   * Alças nos quatro cantos da imagem de mapa: arrastar muda o tamanho mantendo a proporção, com o canto oposto
   * parado. Solta encaixando a largura em 1/4 de quadrado (Alt: livre).
   */
  const resizeStart = useRef<{ ax: number; ay: number; aspect: number; fixedH: boolean } | null>(null);
  function tileResize(t: MapToken, corner: { cx: 0 | 1; cy: 0 | 1 }) {
    const geom = (e: React.PointerEvent, free: boolean) => {
      const s = resizeStart.current!;
      const p = toMap(e.clientX, e.clientY);
      let w = Math.max(1, Math.abs(p.x - s.ax), Math.abs(p.y - s.ay) / s.aspect);
      if (!free) w = Math.max(1, Math.round(w * 4) / 4);
      const h = w * s.aspect;
      return { w, h, x: corner.cx === 1 ? s.ax : s.ax - w, y: corner.cy === 1 ? s.ay : s.ay - h };
    };
    return {
      onPointerDown: (e: React.PointerEvent) => {
        if (e.button !== 0) return;
        e.stopPropagation();
        e.currentTarget.setPointerCapture(e.pointerId);
        const w = t.w ?? 20;
        const h = tileH(t);
        resizeStart.current = { ax: t.x + (1 - corner.cx) * w, ay: t.y + (1 - corner.cy) * h, aspect: h / w, fixedH: !!t.h };
        dragRef.current = t.id;
        setDragging(t.id);
      },
      onPointerMove: (e: React.PointerEvent) => {
        if (!resizeStart.current) return;
        const g = geom(e, true);
        api.setLocal(t.id, { x: g.x, y: g.y, w: g.w, ...(resizeStart.current.fixedH ? { h: g.h } : {}) });
      },
      onPointerUp: (e: React.PointerEvent) => {
        if (!resizeStart.current) return;
        const g = geom(e, e.altKey);
        const fixedH = resizeStart.current.fixedH;
        resizeStart.current = null;
        dragRef.current = null;
        setDragging(null);
        api.setLocal(t.id, { x: g.x, y: g.y, w: g.w, ...(fixedH ? { h: g.h } : {}) });
        void rpc("set_map_tile", { p_token: t.id, p_x: g.x, p_y: g.y, p_w: g.w, p_h: fixedH ? g.h : null });
      },
    };
  }

  /** Muda o tamanho da peça em volta do centro dela (botões − e + da barrinha). */
  function scaleTile(t: MapToken, k: number) {
    const w = t.w ?? 20;
    const h = tileH(t);
    const nw = Math.max(1, w * k);
    const nh = nw * (h / w);
    const x = t.x + (w - nw) / 2;
    const y = t.y + (h - nh) / 2;
    api.setLocal(t.id, { x, y, w: nw, ...(t.h ? { h: nh } : {}) });
    void rpc("set_map_tile", { p_token: t.id, p_x: x, p_y: y, p_w: nw, p_h: t.h ? nh : null });
  }

  /** Uma ficha redonda no tabuleiro (nas fichas comuns ou, com névoa, por cima dela). */
  function renderFicha(t: MapToken) {
    const c = t.character_id ? byChar.get(t.character_id) : undefined;
    const movable = canMove(t);
    const px = tokenPx(t);
    return (
      <button
        key={t.id}
        type="button"
        className={cx(
          styles.token,
          movable && selected === t.id && styles.movable,
          selected === t.id && styles.selected,
          dragging === t.id && styles.dragging,
          c?.owner_id === meId && styles.mine,
          t.hidden && styles.hidden,
          activeTokenId === t.id && styles.activeTurn,
        )}
        aria-label={`${t.label}${t.hidden ? " (escondida)" : ""}${movable ? ", toque para selecionar e arraste para mover (setas também)" : ""}`}
        title={t.label}
        {...tokenProps(t)}
      >
        <TokenFace look={t} px={px} portrait={c?.portrait_url} />
        <TokenHp token={t} note={isMaster ? data.notes[t.id] : undefined} isMaster={isMaster} px={px} />
        <ConditionBadges value={t.condicoes ?? []} px={px} />
        <span className={styles.label}>{t.label}</span>
      </button>
    );
  }

  function tokenProps(t: MapToken) {
    const movable = canMove(t);
    const px = tokenPx(t);
    return {
      "data-token-id": t.id,
      style: { left: t.x * CELL, top: t.y * CELL, width: px, height: px, ["--rot" as string]: `${t.kind === "objeto" ? t.rotation : 0}deg` },
      onPointerDown: (e: React.PointerEvent) => {
        if (e.button === 2) return e.stopPropagation();
        // Com uma ferramenta (régua, desenho…), o toque segue para o mapa.
        if (e.button !== 0 || toolActive) return;
        if (e.altKey) {
          e.stopPropagation();
          return ping({ x: t.x, y: t.y, color: myColor, sceneId: scene.id });
        }
        // Não selecionada (ou de outra pessoa): o toque segue para o fundo, que move a vista ou seleciona.
        if (!movable || selected !== t.id) return;
        e.stopPropagation();
        e.currentTarget.setPointerCapture(e.pointerId);
        const p = toMap(e.clientX, e.clientY);
        tokenDrag.current = { id: t.id, el: e.currentTarget as HTMLElement, x0: e.clientX, y0: e.clientY, dx: t.x - p.x, dy: t.y - p.y, started: false };
      },
      onPointerMove: (e: React.PointerEvent) => {
        const d = tokenDrag.current;
        if (!d || d.id !== t.id) return;
        if (!d.started) {
          if (Math.hypot(e.clientX - d.x0, e.clientY - d.y0) < 4) return;
          d.started = true;
          dragRef.current = t.id;
          setDragging(t.id);
        }
        const p = toMap(e.clientX, e.clientY);
        place(d.el, p.x + d.dx, p.y + d.dy);
      },
      onPointerUp: (e: React.PointerEvent) => {
        const d = tokenDrag.current;
        if (!d || d.id !== t.id) return;
        tokenDrag.current = null;
        if (!d.started) return tap(t.id);
        const m = toMap(e.clientX, e.clientY);
        const p = snap(t, { x: m.x + d.dx, y: m.y + d.dy }, e.altKey);
        settlePlace(d.el, t, p.x, p.y);
        dragRef.current = null;
        setDragging(null);
        void drop(t.id, p.x, p.y);
      },
      onPointerCancel: () => {
        const d = tokenDrag.current;
        if (!d || d.id !== t.id) return;
        tokenDrag.current = null;
        if (!d.started) return;
        // Cancelado (o sistema tomou o toque): volta para onde estava.
        place(d.el, t.x, t.y);
        dragRef.current = null;
        setDragging(null);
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
  const condToken = condFor ? data.tokens.find((t) => t.id === condFor) : undefined;

  // Zoom: só a porcentagem; ao passar o mouse (ou focar) aparecem +, − e encaixar. Fica na coluna da esquerda.
  const zoomEl = (
    <div className={cx(styles.zoom, zoomHost && styles.zoomColumn)} role="group" aria-label="Zoom do mapa">
      <span className={styles.zoomMore}>
        <IconButton icon="minus" variant="ghost" label="Afastar" tooltipSide={zoomHost ? "right" : "top"} onClick={() => zoomCenter(0.8)} />
      </span>
      <button type="button" className={styles.zoomValue} title="Encaixar o mapa na tela" onClick={fit}>
        {/* Escrito pelo paint (muda a cada quadro de zoom sem renderizar o React). */}
        <span ref={zoomLabel} />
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
          data-no-swipe=""
          onPointerDown={onBackgroundDown}
          onPointerMove={onBackgroundMove}
          onPointerUp={onBackgroundUp}
          onPointerCancel={onBackgroundUp}
          onPointerLeave={tools.leave}
          data-tool={toolActive ? tools.tool : undefined}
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
          aria-label={`Mapa: ${scene.name}. Roda do mouse ou pinça para zoom, arraste para mover a vista; toque numa ficha para selecionar e depois arraste para movê-la.`}
        >
          {/* Camada 1: chão e imagens do mapa (peças). */}
          <div ref={floor} className={styles.board}>
            {(scene.floor || tiles.length === 0) && <div className={cx(styles.blank, styles.floorInfinite)} data-floor={scene.floor ?? "lajota"} />}
            {tiles.map((t) => (
              <div key={t.id} className={styles.tileWrap}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  key={t.id}
                  data-token-id={t.id}
                  className={cx(styles.tile, editTiles && styles.tileEditable, editTiles && selected === t.id && styles.tileSelected, dragging === t.id && styles.dragging)}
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
              </div>
            ))}
          </div>
          {/* Camada 2: grade infinita (linhas centradas na borda dos quadrados). */}
          {cellPx && grid.show && <div ref={gridEl} className={styles.gridOverlay} aria-hidden="true" />}
          {/* Camada 3: objetos, fichas e avisos. */}
          <div ref={board} className={cx(styles.board, styles.boardTop)}>
            {objects.map((t) => (
              <button
                key={t.id}
                type="button"
                className={cx(styles.object, canMove(t) && selected === t.id && styles.movable, selected === t.id && styles.selected, dragging === t.id && styles.dragging, t.hidden && styles.hidden)}
                aria-label={t.label}
                title={t.label}
                {...tokenProps(t)}
              >
                <TokenFace look={t} px={tokenPx(t)} />
              </button>
            ))}

            {fichas.filter((t) => !overFog(t)).map(renderFicha)}

            {showStructure &&
              sceneWalls
                .filter((w) => w.kind === "porta")
                .map((w) => {
                  const [[ax, ay], [bx, by]] = w.points as [[number, number], [number, number]];
                  return (
                    <button
                      key={w.id}
                      type="button"
                      className={styles.door}
                      data-open={w.aberta || undefined}
                      style={{ left: ((ax + bx) / 2) * CELL, top: ((ay + by) / 2) * CELL }}
                      aria-label={w.aberta ? "Fechar a porta" : "Abrir a porta"}
                      title={w.aberta ? "Porta aberta: clique para fechar" : "Porta fechada: clique para abrir"}
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={() => {
                        // Na hora nesta tela; o tempo real leva às outras.
                        api.patch((d) => ({ ...d, walls: d.walls.map((x) => (x.id === w.id ? { ...x, aberta: !w.aberta } : x)) }));
                        void api.call("set_map_door", { p_wall: w.id, p_open: !w.aberta }).then((r) => "error" in r && void api.reload());
                      }}
                    />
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
          {/* Camada 4 (PixiJS, em pixels da tela): desenhos, áreas, névoa, réguas. Não pega o toque. */}
          <div ref={layerHost} className={styles.layer} aria-hidden="true" />
          {/* Camada 4b: as fichas do próprio jogador, que a névoa não esconde dele. */}
          <div ref={boardMine} className={cx(styles.board, styles.boardMine)}>
            {fichas.filter(overFog).map(renderFicha)}
          </div>
          {layerFailed && scene.fog && !isMaster && <div className={styles.fogFallback}>Seu navegador não conseguiu desenhar a névoa desta cena.</div>}
          {/* Camada 5 (em pixels da tela, sem zoom): moldura e barrinha do que está selecionado. */}
          {selectedTile && editTiles && isMaster && (
            <div className={styles.overlay}>
              <div
                className={styles.frame}
                style={{
                  left: screenX(selectedTile.x * CELL),
                  top: screenY(selectedTile.y * CELL),
                  width: scaled((selectedTile.w ?? 20) * CELL),
                  height: scaled(tileH(selectedTile) * CELL),
                }}
              >
                {([0, 1] as const).flatMap((cy) =>
                  ([0, 1] as const).map((cx) => (
                    <span
                      key={`${cx}${cy}`}
                      className={styles.handle}
                      data-corner={`${cy ? "b" : "t"}${cx ? "r" : "l"}`}
                      title="Arraste para mudar o tamanho (mantém a proporção; Alt: sem encaixe)"
                      {...tileResize(selectedTile, { cx, cy })}
                    />
                  )),
                )}
              </div>
              <div ref={measureBar} className={styles.actionBar} style={barPosition(settled, (selectedTile.x + (selectedTile.w ?? 20) / 2) * CELL, selectedTile.y * CELL, (selectedTile.y + tileH(selectedTile)) * CELL)} onPointerDown={(e) => e.stopPropagation()}>
                <IconButton icon="minus" variant="ghost" label="Diminuir" onClick={() => scaleTile(selectedTile, 1 / 1.1)} />
                <IconButton icon="plus" variant="ghost" label="Aumentar" onClick={() => scaleTile(selectedTile, 1.1)} />
                <IconButton
                  icon="copy"
                  variant="ghost"
                  label="Duplicar ao lado"
                  onClick={() =>
                    void rpc("add_map_token", {
                      p_scene: scene.id,
                      p_label: "Mapa",
                      p_color: "#9b9ba5",
                      p_image: selectedTile.image_url,
                      p_kind: "mapa",
                      p_size: 1,
                      p_x: selectedTile.x + (selectedTile.w ?? 20),
                      p_y: selectedTile.y,
                      p_hidden: false,
                      p_icon: null,
                      p_w: selectedTile.w ?? 20,
                    })
                  }
                />
                <IconButton
                  icon="trash"
                  variant="ghost"
                  label="Tirar esta imagem do mapa"
                  onClick={() => {
                    setSelected(null);
                    void rpc("remove_map_token", { p_token: selectedTile.id });
                  }}
                />
                <IconButton icon="check" variant="ghost" label="Pronto" onClick={() => setSelected(null)} />
              </div>
            </div>
          )}
          {selectedToken && !dragging && !toolActive && (
            <div className={styles.overlay}>
              <div
                ref={measureBar}
                className={styles.actionBar}
                style={barPosition(settled, selectedToken.x * CELL, (selectedToken.y - selectedToken.size / 2) * CELL, (selectedToken.y + selectedToken.size / 2) * CELL, 18)}
                onPointerDown={(e) => e.stopPropagation()}
              >
                {canMove(selectedToken) && (
                  <span className={styles.actionHint}>
                    <Icon name="move" size={14} /> Arraste
                  </span>
                )}
                {selectedToken.character_id && (
                  <IconButton icon="sheet" variant="ghost" label="Abrir a ficha" onClick={() => onOpenSheet(selectedToken.character_id!)} />
                )}
                <IconButton icon="bell" variant="ghost" label="Chamar atenção aqui" onClick={() => ping({ x: selectedToken.x, y: selectedToken.y, color: myColor, sceneId: scene.id })} />
                {canConditions(selectedToken) && (
                  <Popover.Root>
                    <Popover.Trigger render={<IconButton icon="sparkle" variant="ghost" label="Condições" />} />
                    <Popover.Popup side="top" title={`Condições: ${selectedToken.label}`}>
                      <ConditionPicker value={selectedToken.condicoes ?? []} onChange={(next) => void setConditions(selectedToken, next)} />
                    </Popover.Popup>
                  </Popover.Root>
                )}
                {isMaster && <IconButton icon="pencil" variant="ghost" label="Editar token" onClick={() => onEditToken(selectedToken)} />}
                <IconButton icon="close" variant="ghost" label="Tirar a seleção" onClick={() => setSelected(null)} />
              </div>
            </div>
          )}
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
              {canConditions(ctxToken) && (
                <Menu.Item icon="sparkle" onClick={() => setCondFor(ctxToken.id)}>
                  Condições…
                </Menu.Item>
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
                        <PresetItem key={p.id} preset={p} onPick={() => void addPreset(api, scene.id, p, ctx.x, ctx.y)} />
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
              {isMaster && !editTiles && tiles.length > 0 && onEditTiles && (
                <Menu.Item icon="layers" onClick={onEditTiles}>
                  Ajustar as imagens do mapa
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

      <ToolOptionsBar tools={tools} api={api} scene={scene} isMaster={isMaster} />
      {condToken && (
        <Modal open onOpenChange={(o) => !o && setCondFor(null)} title={`Condições: ${condToken.label}`} description={condToken.character_id ? "Valem para o personagem (aparecem na ficha dele)." : undefined}>
          <ConditionPicker value={condToken.condicoes ?? []} onChange={(next) => void setConditions(condToken, next)} />
        </Modal>
      )}
      {zoomHost ? (
        createPortal(
          <>
            <MapToolButtons tools={tools} side="right" />
            <span className={styles.toolSep} aria-hidden="true" />
            {zoomEl}
          </>,
          zoomHost,
        )
      ) : (
        zoomEl
      )}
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
/** Põe uma ficha da biblioteca: as chamadas em sequência e uma recarga só no fim. */
export async function addPreset(api: Pick<MapApi, "call" | "refresh">, sceneId: string, p: TokenPreset, x: number, y: number) {
  const r = await api.call<string>("add_map_token", {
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
  if (!("data" in r) || !r.data) return;
  if (p.fill || p.icon_color || p.icon_fill || p.border)
    await api.call("style_map_token", { p_token: r.data, p_fill: p.fill, p_icon_color: p.icon_color, p_icon_fill: p.icon_fill, p_border: p.border });
  if (p.notes || p.hp_max)
    await api.call("set_token_notes", {
      p_token: r.data,
      p_notes: p.notes,
      p_hp: p.hp_max,
      p_hp_max: p.hp_max,
    });
  await api.refresh();
}

// Ponto do tabuleiro (em px do mapa, sem zoom) → px da tela, pelas variáveis que o paint escreve no viewport. Assim o
// que fica por cima das camadas acompanha o arrasto e o zoom sem o React renderizar.
const screenX = (px: number, extra = 0) => `calc(var(--vx) + ${px}px * var(--z) + ${extra}px)`;
const screenY = (px: number, extra = 0) => `calc(var(--vy) + ${px}px * var(--z) + ${extra}px)`;
const scaled = (px: number) => `calc(${px}px * var(--z))`;

/**
 * Barrinha de ações acima do que está selecionado (abaixo, se não couber em cima). `x`, `top` e `bottom` em px do mapa;
 * `below` soma px de tela embaixo (o nome da ficha). Em cima ou embaixo decide-se pela vista de quando o gesto parou.
 */
function barPosition(v: View, x: number, top: number, bottom: number, below = 0): React.CSSProperties {
  // Centrada na peça, mas sem sair pelos lados da Mesa (a largura vem de `measureBar`).
  const left = `clamp(calc(var(--bar-w, 0px) / 2 + 8px), ${screenX(x)}, calc(100% - var(--bar-w, 0px) / 2 - 8px))`;
  return v.y + top * v.z > 64
    ? { left, top: screenY(top, -10), transform: "translate(-50%, -100%)" }
    : { left, top: screenY(bottom, below + 10), transform: "translate(-50%, 0)" };
}

/** Guarda a largura da barrinha numa variável, para `barPosition` não deixá-la sair pela borda. */
function measureBar(el: HTMLDivElement | null) {
  if (!el) return;
  const write = () => el.style.setProperty("--bar-w", `${el.offsetWidth}px`);
  write();
  const ro = new ResizeObserver(write);
  ro.observe(el);
  return () => ro.disconnect();
}
