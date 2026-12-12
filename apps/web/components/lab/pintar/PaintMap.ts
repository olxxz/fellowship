// O editor de mapas da Forja (/forja/mapa), desenhado pela placa de vídeo com PixiJS.
//
// O mapa tem duas partes:
// 1. O chão: uma "máscara" de pesos (quanto de cada terreno há em cada ponto) que o pincel pinta. Um shader
//    (terrainShader.ts) transforma esses pesos em grama, terra, areia e mar, com a costa automática.
// 2. Os objetos: uma lista de recortes vistos de cima (árvores, cabanas, carroças, tufos), cada um com posição,
//    giro e tamanho. A sombra é desenhada pelo editor, sempre do mesmo lado, então dá para girar à vontade.
//
// Tudo em pixels da arte: 1 quadrado da grade = 256 px (CELL). A máscara é mais grossa (24 pontos por quadrado):
// a mistura por altura do shader dá o detalhe fino da borda.

import type * as PIXI from "pixi.js";
import { ASSETS, CELL, COAST_TEXTURES, DETAIL_SETS, FLAME_ART, FLOORS, LOGS_URL, KIND_ORDER, ROOFS, TERRAINS, WALLS, TERRAIN_IDS, assetById, isSpacePiece, lightById, pathById, unregisterPiece, PATHS, pieceState, type AssetDef, type AssetKind, type TerrainId } from "@/lib/map/paint/catalog";
import { dayLight, type DayLight } from "@/lib/map/paint/daylight";
import { GRID_DEFAULT, gridLines, gridStep, normalizeGrid, shiftGrid, snapPoint, type GridConfig, type Snap } from "@/lib/map/paint/grid";
import { HOUSE_DEFAULTS, LEVEL_HEIGHT, cloneHouse, hasRoof, houseAt, houseDims, nearestWall, normalizeHouse, openingPlace, openingSpot, runSegments, toggleOpening, wallRuns, wallsForMesa, type House } from "@/lib/map/paint/houses";
import { MAX_EDGES, bounds, centroid, cleanOutline, contains, ellipseShape, lShape, octagonShape, offsetOutline, overlaps, rectShape, rotate, translate } from "@/lib/map/paint/outline";
import { falloff, insidePolygon, visibilityPolygon, type Segment } from "@/lib/map/paint/lighting";
import { blocks, scaleVolumes, stateList, volumeSegments } from "@/lib/map/paint/pieces";
import { distanceToPath, resample, ribbon, smooth, type Pt } from "@/lib/map/paint/paths";
import { cleanAlpha, levelHeight, makeTileable, makeTileableX, scatterInCircle, seeded, type Pixels } from "@/lib/map/paint/pixels";
import { fbm, noise2 } from "@/lib/map/worldgen";
import { HouseLayer } from "./HouseLayer";
import { canvas, loadPieceImage, loadPixels, toCanvas } from "./images";
import { TERRAIN_FRAGMENT, TERRAIN_VERTEX } from "./terrainShader";

export type PaintTool = "terreno" | "forma" | "detalhes" | "arvores" | "objeto" | "casa" | "luz" | "selecionar" | "apagarObjetos" | "mover" | "recorte" | "caminho";
/** O que a ferramenta Casa faz ao clicar: desenhar (ou selecionar e mover) uma construção, ou pôr porta ou janela. */
export type HouseMode = "desenhar" | "porta" | "janela";
/**
 * O formato da construção nova. Arrastando uma caixa: retângulo, L, redonda, oitavado. Clicando os pontos: livre
 * (fecha ao clicar no primeiro ponto, com duplo clique ou Enter) e muralha (uma linha aberta: só a parede).
 */
export type HouseForm = "retangulo" | "L" | "redonda" | "oitavado" | "livre" | "muralha";
export type PaintShape = "retangulo" | "elipse" | "laco";
/** O que o pincel de terreno pinta: um terreno, ou água (apaga a terra). */
export type Brushable = TerrainId | "agua" | "penhasco" | "praia";
export type Starter = "ilha" | "campo" | "mar";

/** Um objeto no mapa. x e y são o centro, em pixels da arte; rot em radianos. */
/** As medidas de uma construção que o painel muda (e as ameias no alto da parede, nas sem telhado). */
export type HouseShape = Required<Pick<House, "wallHeight" | "wallThickness" | "roofShape" | "roofPitch" | "eave">> & { battlements: boolean };

/** O mapa inteiro guardado (navegador ou arquivo da peça "mapa"): ver PaintMap.source(). */
export interface MapSource {
  v?: number;
  cols: number;
  rows: number;
  weights: string;
  cliff?: string;
  objects: MapObject[];
  lights?: MapLight[];
  houses?: House[];
  paths?: MapPath[];
  hour?: number;
  exportRect?: { x: number; y: number; w: number; h: number } | null;
  /** A grade (sem: quadrada de 1,5 m). */
  grid?: GridConfig;
}

/** O que a Mesa recebe ao usar o mapa como cena (o formato de import_map_scene), em quadrados. */
export interface MesaScene {
  cols: number;
  rows: number;
  walls: Array<{ kind: "parede" | "objeto" | "porta"; points: Array<[number, number]>; aberta?: boolean }>;
  lights: Array<{ x: number; y: number; raio: number; cor: string; intensidade: number }>;
}

/** Um caminho com faixa (estrada, cerca): o traço suavizado, em pixels da arte, e a largura em quadrados. */
export interface MapPath {
  id: number;
  kind: string;
  points: Pt[];
  width: number;
  level?: number;
}

export interface MapObject {
  id: number;
  asset: string;
  x: number;
  y: number;
  rot: number;
  scale: number;
  /** Cor multiplicada (variação do pincel: uma copa um pouco mais escura ou mais amarelada). Sem: a cor original. */
  tint?: number;
  /** Altura em metros (sem: a do catálogo). */
  height?: number;
  /** O estado da peça (a fogueira apagada, o lobo dormindo). Sem: o primeiro. */
  state?: string;
  /** O andar (0 = térreo, sem: térreo). */
  level?: number;
}

/** Uma luz no mapa (tocha, fogueira…): o tipo vem de LIGHTS (catálogo). */
export interface MapLight {
  id: number;
  kind: string;
  x: number;
  y: number;
  /**
   * Os ajustes desta luz (sem: os do tipo). A luz é um componente só: o tipo dá os valores iniciais e o desenho
   * da chama; cada luz pode mudar cor, brilho, pureza da cor, alcance e altura, e esconder a chama (luz invisível).
   */
  height?: number;
  radius?: number;
  color?: number;
  /** Brilho, 0,1 a 1. */
  intensity?: number;
  /** Pureza da cor, 0 (branca) a 1 (a cor cheia). */
  saturation?: number;
  /** false: sem o desenho da chama (a luz continua). */
  flame?: boolean;
  /** Presa a um objeto: anda com ele e, sem altura própria, fica na altura dele (a tocha no poste). */
  attachedTo?: number;
  /** A luz é do estado da peça (a chama da fogueira acesa): some ou muda quando o estado muda. */
  owned?: boolean;
  /** O andar (0 = térreo, sem: térreo). */
  level?: number;
}

/** O que a interface precisa saber do editor (para os botões de desfazer e o objeto selecionado). */
export interface PaintStatus {
  canUndo: boolean;
  canRedo: boolean;
  selected: MapObject | null;
  selectedLight: MapLight | null;
  /** Os valores que valem na luz selecionada (os dela, do objeto em que está presa ou do tipo). */
  lightValues: { height: number; radius: number; color: number; intensity: number; saturation: number; flame: boolean; attached: boolean } | null;
  selectedHouse: House | null;
  cols: number;
  rows: number;
  /** O andar em edição e quantos andares o mapa tem (com algo neles). */
  level: number;
  levels: number;
  /** A área da imagem exportada (sem: o mapa inteiro). */
  exportRect: { x: number; y: number; w: number; h: number } | null;
  /** A grade do mapa (o painel mostra a de um mapa aberto). */
  grid: GridConfig;
  /** Quantos pontos já foram clicados na construção livre ou na muralha (0: nenhuma sendo desenhada). */
  draft: number;
}

/**
 * Um andar do mapa: as camadas dele, de baixo para cima, e o mapa de luz dele. Os andares se empilham (o de cima
 * cobre o de baixo onde tem piso). O térreo tem também o chão pintado, que fica embaixo de todos.
 */
interface Level {
  root: PIXI.Container;
  /** Escurece o que está embaixo quando o mestre edita este andar (só nos andares de cima). */
  veil: PIXI.Graphics;
  houses: HouseLayer;
  layers: Record<AssetKind | "sombras", PIXI.Container>;
  flameUnder: PIXI.Container;
  flameLayer: PIXI.Container;
  /** O mapa de luz do andar. Nos andares de cima, recortado pela área com piso (fora dela, quem aparece é o andar de baixo). */
  light: { scene: PIXI.Container; rt: PIXI.RenderTexture; overlay: PIXI.Sprite; area: PIXI.Graphics | null } | null;
}

/** Quantos andares o editor oferece (térreo e mais dois). */
const MAX_LEVELS = 3;

/** O andar de algo (sem: térreo). */
const lvl = (x: { level?: number }) => x.level ?? 0;

/** Pontos da máscara por quadrado, e quantos pixels da arte cada ponto cobre. */
const MASK = 24;
/**
 * O maior lado do mapa, em quadrados (64 = 96 m). O mapa cresce para qualquer lado até aqui; mais que isso pede o
 * mapa em pedaços (cada um com a própria máscara), que fica para depois.
 */
export const MAX_CELLS = 64;
/** Quantos quadrados o mapa cresce de uma vez (pelos botões ou ao pintar na borda). */
const GROW = 4;
const WS = CELL / MASK;
/** Cada repetição das texturas de terreno cobre 4 quadrados (1024 px). */
const TILE = 1024;
const MAX_UNDO = 40;
// v2: o segundo terreno deixou de ser a grama florida e virou pedra (mapas antigos começam de novo).
const SAVE_KEY = "lab:pintar:v2";

/** A sombra de cada tipo: deslocamento (fração da largura) e opacidade. A luz vem do alto, à esquerda. */
const SHADOW: Record<AssetKind, { offset: number; alpha: number } | null> = {
  detalhe: null,
  objeto: { offset: 0.05, alpha: 0.4 },
  estrutura: { offset: 0.05, alpha: 0.42 },
  arvore: { offset: 0.09, alpha: 0.42 },
};

const smoothstep = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Uma textura de terreno pronta para o shader: a cor (emendável) com a altura no canal alfa. */
/**
 * Uma textura do chão emendável, com o mapa de altura no canal alfa (o shader usa para o relevo e para a mistura
 * entre terrenos). Sem mapa de altura (a água, a rocha da borda): alfa cheio.
 */
async function loadTexture(colorUrl: string, heightUrl?: string): Promise<Pixels> {
  const [color, height] = await Promise.all([loadPixels(colorUrl), heightUrl ? loadPixels(heightUrl) : null]);
  const c = makeTileable(color);
  const h = height ? makeTileable(levelHeight(height)) : null;
  const out = new Uint8ClampedArray(c.data);
  for (let i = 3; i < out.length; i += 4) out[i] = h ? h.data[i - 3]! : 255;
  return { width: c.width, height: c.height, data: out };
}
const loadTerrain = (id: TerrainId) => loadTexture(TERRAINS[id].color, TERRAINS[id].height);

/** Um recorte limpo (sem poeira) e a sombra dele (a silhueta borrada), em canvas. */
async function loadSprite(def: AssetDef, url: string) {
  const raw = await loadPieceImage(url);
  // Poeira: pedaços menores que 0,05% da imagem (no mínimo 6 px) somem.
  const clean = cleanAlpha(raw, Math.max(6, Math.round(raw.width * raw.height * 0.0005)));
  const img = canvas(clean.width, clean.height);
  img.getContext("2d")!.putImageData(new ImageData(new Uint8ClampedArray(clean.data), clean.width, clean.height), 0, 0);
  if (!SHADOW[def.kind]) return { img, shadow: null, pad: 0 };
  const blur = Math.round(clean.width * 0.025);
  const pad = blur * 3;
  const silhouette = canvas(clean.width, clean.height);
  const sctx = silhouette.getContext("2d")!;
  sctx.drawImage(img, 0, 0);
  sctx.globalCompositeOperation = "source-in";
  sctx.fillStyle = "#000";
  sctx.fillRect(0, 0, clean.width, clean.height);
  const shadow = canvas(clean.width + pad * 2, clean.height + pad * 2);
  const shctx = shadow.getContext("2d")!;
  shctx.filter = `blur(${blur}px)`;
  shctx.drawImage(silhouette, pad, pad);
  return { img, shadow, pad };
}

/** Uint8Array ↔ texto (para guardar a máscara no navegador). */
const toBase64 = (a: Uint8Array) => {
  let s = "";
  for (let i = 0; i < a.length; i += 0x8000) s += String.fromCharCode(...a.subarray(i, i + 0x8000));
  return btoa(s);
};
const fromBase64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

/** Desfoque rápido (caixa, separável, bordas repetidas), para a distância até a água. */
function boxBlur(src: Float32Array, w: number, h: number, r: number, passes: number) {
  let a: Float32Array = src;
  let b: Float32Array = new Float32Array(a.length);
  const line = (get: (i: number) => number, set: (i: number, v: number) => void, n: number) => {
    let sum = 0;
    for (let i = -r; i <= r; i++) sum += get(Math.min(n - 1, Math.max(0, i)));
    for (let i = 0; i < n; i++) {
      set(i, sum / (2 * r + 1));
      sum += get(Math.min(n - 1, i + r + 1)) - get(Math.max(0, i - r));
    }
  };
  for (let p = 0; p < passes; p++) {
    for (let y = 0; y < h; y++)
      line(
        (i) => a[y * w + i]!,
        (i, v) => (b[y * w + i] = v),
        w,
      );
    [a, b] = [b, a];
    for (let x = 0; x < w; x++)
      line(
        (i) => a[i * w + x]!,
        (i, v) => (b[i * w + x] = v),
        h,
      );
    [a, b] = [b, a];
  }
  return a;
}

interface Snapshot {
  cols: number;
  rows: number;
  paths: MapPath[];
  weights: Uint8Array;
  cliff: Uint8Array;
  objects: MapObject[];
  lights: MapLight[];
  houses: House[];
  grid: GridConfig;
}

/** Resolução das luzes: 1 ponto do mapa de luz para 16 pixels da arte (a luz é suave, não precisa de mais). */
const LM = 16;

export class PaintMap {
  private readonly P: typeof PIXI;
  private readonly app: PIXI.Application;
  private readonly view: PIXI.Container;
  private readonly content: PIXI.Container;
  private readonly terrainTextures: PIXI.TextureSource[];
  private readonly sprites = new Map<string, { tex: PIXI.Texture; shadow: PIXI.Texture | null; pad: number; def: AssetDef }>();
  private readonly onStatus: (s: PaintStatus) => void;
  private readonly cleanup: Array<() => void> = [];

  // O mapa.
  private cols = 24;
  private rows = 16;
  private mw = 0;
  private mh = 0;
  private weights = new Uint8Array(0);
  private coast = new Uint8Array(0);
  /** Onde a costa é penhasco (0 a 255): sem praia, com borda de pedra e sombra na água. */
  private cliff = new Uint8Array(0);
  private objects: MapObject[] = [];
  private lights: MapLight[] = [];
  private houses: House[] = [];
  private nextId = 1;

  // As casas.
  private readonly houseLayer: HouseLayer;
  private houseMode: HouseMode = "desenhar";
  private floorMat = FLOORS[0]!.id;
  private roofMat = ROOFS[0]!.id;
  private wallMat = WALLS[0]!.id;
  private selectedHouse: number | null = null;
  private showRoofs = true;
  private houseColors: NonNullable<House["colors"]> = {};
  /** As medidas das próximas casas (altura e espessura da parede, telhado). */
  private houseShape: HouseShape = { ...HOUSE_DEFAULTS, battlements: false };
  private houseForm: HouseForm = "retangulo";
  /** Como os pontos das construções encaixam (na grade, no meio passo, ou livres). */
  private snap: Snap = "grade";
  /** A largura das portas novas, em quadrados (2 ou 3: porta dupla, portão). */
  private doorWidth = 1;
  /** Os pontos já clicados da construção livre ou da muralha, em quadrados. */
  private draft: Array<[number, number]> = [];
  private gridCfg: GridConfig = { ...GRID_DEFAULT };
  private readonly gridMask: PIXI.Graphics;
  /**
   * A última quina agarrada (construção, quina e quando): o duplo clique só tira uma quina se os dois cliques foram
   * nela (o duplo clique que termina uma muralha não pode apagar o ponto que acabou de pôr).
   */
  private lastGrab: { house: number; index: number; at: number } | null = null;

  // A luz: a hora do dia (0 a 24) e o que sai dela (cor do ambiente, direção e tamanho das sombras).
  private hour = 14;
  private day: DayLight = dayLight(14);
  private lightKind = "tocha";
  private selectedLight: number | null = null;

  private glow: PIXI.Texture | null = null;
  private readonly glows = new Map<number, { sprite: PIXI.Sprite; mask: PIXI.Graphics }>();
  /** O que cada luz alcança (polígono, em pixels da arte), recalculado quando algo muda (paredes, objetos, luzes). */
  private readonly reach = new Map<number, number[]>();
  private occlusionDirty = true;
  /** Os desenhos de cada luz: a chama (acima da escuridão) e a base (lenha), por luz. */
  private readonly fires: Map<string, PIXI.Texture>;
  private readonly flames = new Map<number, { flame: PIXI.Sprite | null; base: PIXI.Sprite | null; key: string | null }>();
  /** Os andares (o 0 é o térreo) e o que o mestre está editando. Os de cima do editado ficam escondidos. */
  private readonly levels: Level[] = [];
  private readonly levelsRoot: PIXI.Container;
  private readonly mapMask: PIXI.Graphics;
  private level = 0;
  /** Exportando: todos os andares aparecem, sem o véu. */
  private viewAll = false;
  /** A área da imagem exportada, em quadrados (sem: o mapa inteiro). */
  private exportRect: { x: number; y: number; w: number; h: number } | null = null;
  /** Pintar além da borda aumenta o mapa. */
  private autoGrow = true;
  /** Os caminhos com faixa (estrada, cerca) e o desenho deles; o tipo e a largura do próximo. */
  private paths: MapPath[] = [];
  private readonly pathMeshes: PIXI.Mesh<PIXI.MeshGeometry, PIXI.Shader>[] = [];
  private readonly pathTextures: Map<string, PIXI.Texture>;
  private pathKind = PATHS[0]!.id;
  private pathWidth = PATHS[0]!.width;
  // Variação do pincel de árvores e de detalhes (0 a 1).
  private sizeVar = 0.3;
  private colorVar = 0.1;

  // O que vai para a placa de vídeo.
  private terrain: PIXI.Mesh<PIXI.Geometry, PIXI.Shader> | null = null;
  /** Os números do shader que mudam com o tempo (água) e com a opção de praia. */
  private uniforms: { uTime: number; uBeach: number } | null = null;
  private splatSource: PIXI.BufferImageSource | null = null;
  private coastSource: PIXI.BufferImageSource | null = null;

  private readonly shown = new Map<number, { sprite: PIXI.Sprite; shadow: PIXI.Sprite | null }>();
  private readonly grid: PIXI.Graphics;
  private readonly overlay: PIXI.Graphics;
  private splatDirty = false;
  private coastDirty = false;
  private lastCoast = 0;

  // Ferramentas.
  private tool: PaintTool = "terreno";
  private brushTerrain: Brushable = "grama";
  private shape: PaintShape = "retangulo";
  private detailSet = "misto";
  private placeAsset = "cabana";
  private brushSize = 2; // raio em quadrados
  private strength = 0.6;
  private beach = true;
  private showGrid = true;
  private selected: number | null = null;
  private stroke: { kind: "pintar" | "forma" | "mover" | "arrastar" | "espalhar" | "apagar" | "casa" | "moverCasa" | "vertice" | "recorte" | "caminho"; last: [number, number]; start: [number, number]; points: Array<[number, number]>; grab?: [number, number]; vertex?: number } | null = null;
  private pan: { x: number; y: number; vx: number; vy: number; button: number } | null = null;
  /**
   * Quem mostra o menu do objeto (clique direito sem arrastar): a interface põe a função aqui. Recebe a posição na
   * tela e o objeto (já selecionado).
   */
  onObjectMenu: ((m: { x: number; y: number; id: number }) => void) | null = null;
  private pointer: [number, number] | null = null;
  private spaceDown = false;
  private readonly rand = seeded(Date.now() & 0xffff);

  // Desfazer e refazer.
  private undoStack: Snapshot[] = [];
  private redoStack: Snapshot[] = [];
  private saveTimer: ReturnType<typeof setTimeout> | undefined;

  static async create(host: HTMLElement, onStatus: (s: PaintStatus) => void) {
    const P = await import("pixi.js");
    const app = new P.Application();
    await app.init({ resizeTo: host, background: "#16232c", antialias: true, autoDensity: true, resolution: Math.min(2, window.devicePixelRatio || 1), preference: "webgl" });
    host.appendChild(app.canvas);
    // As chamas pintadas (cada uma na cor dela e em cinza, que o editor tinge) e a lenha da luz Fogueira posta solta.
    const fires = new Map<string, PIXI.Texture>();
    const art = async (key: string, url: string) => fires.set(key, P.Texture.from(toCanvas(await loadPixels(url))));
    await Promise.all([
      ...Object.entries(FLAME_ART).flatMap(([id, f]) => [art(`chama:${id}:cor`, f.cor), art(`chama:${id}:cinza`, f.cinza)]),
      art("lenha", LOGS_URL),
    ]);
    const [terrains, sprites, houses] = await Promise.all([
      // Os quatro terrenos e, depois deles, as texturas da costa (rocha, areia molhada, água rasa, água funda).
      Promise.all([...TERRAIN_IDS.map(loadTerrain), ...[COAST_TEXTURES.rocha, COAST_TEXTURES.areiaMolhada, COAST_TEXTURES.aguaRasa, COAST_TEXTURES.aguaFunda].map((u) => loadTexture(u))]),
      // Uma imagem para cada estado de cada peça (chave "peça:estado").
      // Uma imagem que não carrega (a peça do Cenário com o arquivo apagado) não derruba o editor: a peça sai da lista.
      Promise.all(
        ASSETS.flatMap((a) =>
          stateList(a).map(async (st) => {
            try {
              return [`${a.id}:${st.id}`, a, await loadSprite(a, pieceState(a, st.id).url)] as const;
            } catch (e) {
              if (!isSpacePiece(a.id)) throw e;
              unregisterPiece(a.id);
              return null;
            }
          }),
        ),
      ).then((list) => list.filter((x) => x !== null)),
      HouseLayer.load(P),
    ]);
    // As faixas dos caminhos repetem no comprimento.
    const pathTextures = new Map<string, PIXI.Texture>();
    await Promise.all(
      PATHS.filter((d) => d.url).map(async (d) => {
        const c = toCanvas(makeTileableX(await loadPixels(d.url!)));
        pathTextures.set(d.id, new P.Texture({ source: new P.CanvasSource({ resource: c, addressMode: "repeat", autoGenerateMipmaps: true }) }));
      }),
    );
    return new PaintMap(P, app, terrains, sprites, houses, fires, pathTextures, onStatus);
  }

  private constructor(
    P: typeof PIXI,
    app: PIXI.Application,
    terrains: Pixels[],
    sprites: ReadonlyArray<readonly [string, AssetDef, Awaited<ReturnType<typeof loadSprite>>]>,
    houseLayer: HouseLayer,
    fires: Map<string, PIXI.Texture>,
    pathTextures: Map<string, PIXI.Texture>,
    onStatus: (s: PaintStatus) => void,
  ) {
    this.pathTextures = pathTextures;
    this.houseLayer = houseLayer;
    this.fires = fires;
    this.P = P;
    this.app = app;
    this.onStatus = onStatus;
    // Texturas dos terrenos: repetem (repeat) e têm mipmaps (não cintilam quando a vista está longe).
    this.terrainTextures = terrains.map(
      (t) =>
        new P.BufferImageSource({
          resource: new Uint8Array(t.data.buffer),
          width: t.width,
          height: t.height,
          format: "rgba8unorm",
          alphaMode: "no-premultiply-alpha",
          addressMode: "repeat",
          scaleMode: "linear",
          mipmapFilter: "linear",
          autoGenerateMipmaps: true,
        }),
    );
    for (const [key, def, s] of sprites) {
      const tex = new P.Texture({ source: new P.CanvasSource({ resource: s.img, autoGenerateMipmaps: true }) });
      const shadow = s.shadow ? new P.Texture({ source: new P.CanvasSource({ resource: s.shadow, autoGenerateMipmaps: true }) }) : null;
      this.sprites.set(key, { tex, shadow, pad: s.pad, def });
    }

    this.view = new P.Container();
    this.content = new P.Container();
    this.view.addChild(this.content);
    app.stage.addChild(this.view);
    this.grid = new P.Graphics();
    this.overlay = new P.Graphics();
    // O chão pintado entra embaixo de tudo (resize); depois os andares, um sobre o outro; a grade por cima.
    this.levelsRoot = new P.Container();
    // Tudo o que passa da borda (a copa na beira, a estrada que sai do mapa) é cortado: o mapa é o que vai na imagem.
    this.mapMask = new P.Graphics();
    this.levelsRoot.mask = this.mapMask;
    // A grade também é cortada na borda (as linhas dos hexágonos passam dela).
    this.gridMask = new P.Graphics();
    this.grid.mask = this.gridMask;
    this.content.addChild(this.levelsRoot, this.mapMask, this.grid, this.gridMask);
    this.levelAt(0);
    this.view.addChild(this.overlay);
    // O brilho de uma luz: um degradê redondo, do centro (cheio) até a borda (nada), desenhado uma vez.
    const g = canvas(128, 128);
    const gctx = g.getContext("2d")!;
    const grad = gctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    // Cai como luz de verdade: forte no meio e sumindo rápido (sem "chapar" a área inteira).
    grad.addColorStop(0, "rgba(255,255,255,0.95)");
    grad.addColorStop(0.2, "rgba(255,255,255,0.6)");
    grad.addColorStop(0.5, "rgba(255,255,255,0.22)");
    grad.addColorStop(0.8, "rgba(255,255,255,0.06)");
    grad.addColorStop(1, "rgba(255,255,255,0)");
    gctx.fillStyle = grad;
    gctx.fillRect(0, 0, 128, 128);
    this.glow = P.Texture.from(g);

    let time = 0;
    const tick = (t: PIXI.Ticker) => {
      time += t.deltaMS / 1000;
      if (this.uniforms) this.uniforms.uTime = time;
      this.renderLights(time);
      if (this.splatDirty) {
        this.splatSource?.update();
        this.splatDirty = false;
      }
      // A costa é refeita no máximo a cada 150 ms enquanto pinta (e sempre ao soltar).
      if (this.coastDirty && (!this.stroke || time - this.lastCoast > 0.15)) {
        this.rebuildCoast();
        this.lastCoast = time;
      }
      this.drawOverlay();
    };
    app.ticker.add(tick);
    this.cleanup.push(() => app.ticker.remove(tick));

    this.bindInput();
    if (!this.load()) this.start("ilha", 24, 16);
  }

  // ───────────────────────────── Estado público ─────────────────────────────

  setTool(t: PaintTool) {
    this.tool = t;
    if (t !== "selecionar" && t !== "objeto") this.select(null);
    if (t !== "luz") this.selectedLight = null;
    if (t !== "casa" && this.selectedHouse !== null) {
      this.selectedHouse = null;
      this.redrawHouses();
    }
    if (t !== "casa") this.cancelDraft();
    this.app.canvas.style.cursor = t === "mover" ? "grab" : t === "selecionar" || t === "luz" || t === "casa" ? "default" : "crosshair";
  }
  setTerrain(t: Brushable) {
    this.brushTerrain = t;
  }
  setShape(s: PaintShape) {
    this.shape = s;
  }
  setDetailSet(s: string) {
    if (DETAIL_SETS[s]) this.detailSet = s;
  }
  setPlaceAsset(id: string) {
    if (assetById(id)) this.placeAsset = id;
  }
  setBrush(radiusSquares: number) {
    this.brushSize = radiusSquares;
  }
  setStrength(s: number) {
    this.strength = s;
  }
  setBeach(on: boolean) {
    this.beach = on;
    if (this.uniforms) this.uniforms.uBeach = on ? 1 : 0;
  }
  setGrid(on: boolean) {
    this.showGrid = on;
    this.grid.visible = on;
  }
  /** Troca a grade (tipo, tamanho, na imagem). Fica guardada com o mapa. */
  setGridConfig(cfg: Omit<GridConfig, "ox" | "oy">) {
    const next = normalizeGrid({ ...this.gridCfg, ...cfg });
    if (JSON.stringify(next) === JSON.stringify(this.gridCfg)) return;
    this.gridCfg = next;
    this.drawGrid();
    this.changed();
  }

  /**
   * Aumenta o mapa: tantos quadrados a mais de cada lado (até MAX_CELLS). O que já existe fica onde está na tela
   * (crescer para a esquerda ou para cima empurra as coordenadas, e a vista anda junto). A borda nova continua o
   * terreno da borda velha (a grama segue grama, o mar segue mar).
   */
  expand(left: number, top: number, right: number, bottom: number) {
    const cols = Math.min(MAX_CELLS, this.cols + left + right);
    const rows = Math.min(MAX_CELLS, this.rows + top + bottom);
    // Sem espaço: corta do lado pedido.
    left = Math.min(left, cols - this.cols);
    top = Math.min(top, rows - this.rows);
    if (cols === this.cols && rows === this.rows) return false;
    const [ow, oh, oldW, oldC] = [this.mw, this.mh, this.weights, this.cliff];
    this.resize(cols, rows);
    const ox = left * MASK;
    const oy = top * MASK;
    for (let y = 0; y < this.mh; y++)
      for (let x = 0; x < this.mw; x++) {
        // O ponto velho mais perto (dentro do mapa velho): a borda se estende.
        const sx = Math.min(ow - 1, Math.max(0, x - ox));
        const sy = Math.min(oh - 1, Math.max(0, y - oy));
        const inside = x - ox === sx && y - oy === sy;
        const si = sy * ow + sx;
        const di = y * this.mw + x;
        this.weights.set(oldW.subarray(si * 4, si * 4 + 4), di * 4);
        // O penhasco não se estende (é desenho da borda, não do terreno).
        if (inside) this.cliff[di] = oldC[si]!;
      }
    const dx = left * CELL;
    const dy = top * CELL;
    for (const o of this.objects) [o.x, o.y] = [o.x + dx, o.y + dy];
    for (const l of this.lights) [l.x, l.y] = [l.x + dx, l.y + dy];
    this.houses = this.houses.map((h) => ({ ...h, outline: translate(h.outline, left, top) }));
    this.draft = this.draft.map(([x, y]) => [x + left, y + top]);
    this.gridCfg = shiftGrid(this.gridCfg, left, top);
    for (const p of this.paths) p.points = p.points.map(([x, y]) => [x + dx, y + dy]);
    if (this.exportRect) this.exportRect = { ...this.exportRect, x: this.exportRect.x + left, y: this.exportRect.y + top };
    this.view.position.set(this.view.x - dx * this.view.scale.x, this.view.y - dy * this.view.scale.y);
    this.refreshAll();
    this.syncLights();
    this.changed();
    return true;
  }
  /** Aumenta o mapa por um lado (botões do painel), guardando para desfazer. */
  grow(side: "n" | "s" | "l" | "o") {
    this.pushUndo();
    if (!this.expand(side === "o" ? GROW : 0, side === "n" ? GROW : 0, side === "l" ? GROW : 0, side === "s" ? GROW : 0)) this.undoStack.pop();
  }
  setAutoGrow(on: boolean) {
    this.autoGrow = on;
  }
  /** Volta a exportar o mapa inteiro. */
  clearExportRect() {
    this.exportRect = null;
    this.changed();
  }

  /** Um mapa novo, de um dos modelos, com o tamanho em quadrados. */
  start(kind: Starter, cols: number, rows: number) {
    this.pushUndo();
    this.resize(cols, rows);
    this.objects = [];
    this.lights = [];
    this.houses = [];
    this.paths = [];
    this.selectedHouse = null;
    this.syncLights();
    this.cliff.fill(0);
    this.exportRect = null;
    if (kind === "mar") this.weights.fill(0);
    else this.generate(kind);
    this.refreshAll();
    this.fit();
    this.changed();
  }

  undo() {
    const s = this.undoStack.pop();
    if (!s) return;
    this.redoStack.push(this.snapshot());
    this.restore(s);
  }
  redo() {
    const s = this.redoStack.pop();
    if (!s) return;
    this.undoStack.push(this.snapshot());
    this.restore(s);
  }

  /** Gira o objeto selecionado (em graus). */
  rotateSelected(deg: number) {
    const o = this.objects.find((x) => x.id === this.selected);
    if (!o) return;
    this.pushUndo();
    o.rot += (deg * Math.PI) / 180;
    this.placeShown(o);
    this.changed();
  }
  scaleSelected(f: number) {
    const o = this.objects.find((x) => x.id === this.selected);
    if (!o) return;
    this.pushUndo();
    o.scale = Math.min(2, Math.max(0.4, o.scale * f));
    this.placeShown(o);
    this.changed();
  }
  deleteSelected() {
    const id = this.selected;
    if (id === null) return;
    this.pushUndo();
    this.removeObjects((o) => o.id === id);
    this.select(null);
    this.changed();
  }

  /** O mapa inteiro em PNG. `scale`: 1 = 256 px por quadrado; 0,5 = metade (arquivo bem menor). */
  async exportPng(scale = 0.5): Promise<Blob> {
    const gridWas = this.grid.visible;
    this.grid.visible = !!this.gridCfg.inImage;
    // Na imagem, o telhado da casa em edição volta (some só na tela do mestre).
    const editing = this.selectedHouse;
    this.selectedHouse = null;
    this.redrawHouses();
    // Na imagem vão todos os andares, sem o véu de edição.
    this.viewAll = true;
    this.drawHousesNow();
    const r = this.exportRect ?? { x: 0, y: 0, w: this.cols, h: this.rows };
    const c = this.app.renderer.extract.canvas({ target: this.content, frame: new this.P.Rectangle(r.x * CELL, r.y * CELL, r.w * CELL, r.h * CELL), resolution: scale }) as HTMLCanvasElement;
    this.grid.visible = gridWas;
    this.selectedHouse = editing;
    this.viewAll = false;
    this.redrawHouses();
    return new Promise((ok, fail) => c.toBlob((b) => (b ? ok(b) : fail(new Error("Não deu para gerar a imagem."))), "image/png"));
  }

  destroy() {
    clearTimeout(this.saveTimer);
    this.cleanup.forEach((f) => f());
    this.terrain?.shader?.destroy();
    this.app.destroy({ removeView: true }, { children: true });
    for (const s of this.terrainTextures) s.destroy();
    for (const s of this.sprites.values()) {
      s.tex.destroy(true);
      s.shadow?.destroy(true);
    }
    this.splatSource?.destroy();
    this.coastSource?.destroy();
    for (const L of this.levels) L.light?.rt.destroy(true);
    this.glow?.destroy(true);
    for (const L of this.levels.slice(1)) L.houses.destroy();
    this.houseLayer.destroy();
    for (const t of this.fires.values()) t.destroy(true);
    for (const t of this.pathTextures.values()) t.destroy(true);
  }

  // ───────────────────────────── O chão ─────────────────────────────

  /** Muda o tamanho do mapa (zera a máscara) e refaz a malha do chão. */
  private resize(cols: number, rows: number) {
    const P = this.P;
    this.cols = cols;
    this.rows = rows;
    this.mw = cols * MASK;
    this.mh = rows * MASK;
    this.weights = new Uint8Array(this.mw * this.mh * 4);
    this.coast = new Uint8Array(this.mw * this.mh * 4);
    this.cliff = new Uint8Array(this.mw * this.mh);
    // A malha e o shader saem antes das texturas que ele usa.
    this.terrain?.shader?.destroy();
    this.terrain?.destroy();
    this.splatSource?.destroy();
    this.coastSource?.destroy();
    const data = (resource: Uint8Array) =>
      new P.BufferImageSource({ resource, width: this.mw, height: this.mh, format: "rgba8unorm", alphaMode: "no-premultiply-alpha", scaleMode: "linear", addressMode: "clamp-to-edge" });
    this.splatSource = data(this.weights);
    this.coastSource = data(this.coast);
    const W = cols * CELL;
    const H = rows * CELL;
    const geometry = new P.Geometry({ attributes: { aPosition: [0, 0, W, 0, W, H, 0, H], aUV: [0, 0, 1, 0, 1, 1, 0, 1] }, indexBuffer: [0, 1, 2, 0, 2, 3] });
    const shader = P.Shader.from({
      gl: { vertex: TERRAIN_VERTEX, fragment: TERRAIN_FRAGMENT },
      resources: {
        uSplat: this.splatSource,
        uCoast: this.coastSource,
        uT0: this.terrainTextures[0]!,
        uT1: this.terrainTextures[1]!,
        uT2: this.terrainTextures[2]!,
        uT3: this.terrainTextures[3]!,
        uRock: this.terrainTextures[4]!,
        uWet: this.terrainTextures[5]!,
        uShallow: this.terrainTextures[6]!,
        uDeep: this.terrainTextures[7]!,
        terrainUniforms: {
          uWorld: { value: [W, H], type: "vec2<f32>" },
          uTile: { value: TILE, type: "f32" },
          uTime: { value: 0, type: "f32" },
          uBeach: { value: this.beach ? 1 : 0, type: "f32" },
        },
      },
    });
    this.uniforms = shader.resources.terrainUniforms.uniforms as { uTime: number; uBeach: number };
    this.terrain = new P.Mesh({ geometry, shader });
    this.content.addChildAt(this.terrain, 0);
    this.makeLightmap();
    this.mapMask.clear().rect(0, 0, W, H).fill(0xffffff);
    this.drawGrid();
  }

  /** Pinta um círculo do terreno escolhido (ou água) em (wx, wy), raio em pixels da arte. */
  private dab(wx: number, wy: number, r: number, t: Brushable, s: number) {
    const mx = wx / WS;
    const my = wy / WS;
    const mr = r / WS;
    const x0 = Math.max(0, Math.floor(mx - mr));
    const x1 = Math.min(this.mw - 1, Math.ceil(mx + mr));
    const y0 = Math.max(0, Math.floor(my - mr));
    const y1 = Math.min(this.mh - 1, Math.ceil(my + mr));
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) {
        const d = Math.hypot(x + 0.5 - mx, y + 0.5 - my) / mr;
        if (d < 1) this.applyAt(y * this.mw + x, t, s * (1 - smoothstep(0.55, 1, d)));
      }
    this.splatDirty = this.coastDirty = true;
  }

  /** Num ponto da máscara, puxa os pesos na direção do terreno `t` (ou de nada, se for água) com força f. */
  private applyAt(p: number, t: Brushable, f: number) {
    if (f <= 0) return;
    // Penhasco e praia não mudam o terreno: marcam como é a costa naquele trecho.
    if (t === "penhasco" || t === "praia") {
      const v = this.cliff[p]!;
      this.cliff[p] = t === "penhasco" ? Math.ceil(v + (255 - v) * f) : Math.floor(v * (1 - f));
      return;
    }
    const w = this.weights;
    const o = p * 4;
    const k = t === "agua" ? -1 : TERRAIN_IDS.indexOf(t);
    for (let c = 0; c < 4; c++) {
      const v = w[o + c]!;
      w[o + c] = c === k ? Math.ceil(v + (255 - v) * f) : Math.floor(v * (1 - f));
    }
  }

  /** Preenche uma forma (desenhada num canvas do tamanho da máscara) com o terreno escolhido. */
  private fillShape(draw: (ctx: CanvasRenderingContext2D) => void) {
    const c = canvas(this.mw, this.mh);
    const ctx = c.getContext("2d", { willReadFrequently: true })!;
    ctx.filter = "blur(0.7px)";
    ctx.scale(1 / WS, 1 / WS);
    ctx.fillStyle = "#fff";
    ctx.beginPath();
    draw(ctx);
    ctx.fill();
    const a = ctx.getImageData(0, 0, this.mw, this.mh).data;
    const s = Math.max(this.strength, 0.85);
    for (let p = 0; p < this.mw * this.mh; p++) this.applyAt(p, this.brushTerrain, (a[p * 4 + 3]! / 255) * s);
    this.splatDirty = this.coastDirty = true;
  }

  /** A distância até a água, borrando a terra: pouco (praia e espuma) e muito (água rasa). */
  private rebuildCoast() {
    const n = this.mw * this.mh;
    const land = new Float32Array(n);
    for (let p = 0; p < n; p++) {
      const o = p * 4;
      land[p] = Math.min(1, (this.weights[o]! + this.weights[o + 1]! + this.weights[o + 2]! + this.weights[o + 3]!) / 255);
    }
    const near = boxBlur(land, this.mw, this.mh, Math.round(MASK * 0.6), 2);
    const far = boxBlur(land, this.mw, this.mh, Math.round(MASK * 2.2), 2);
    const cliff = boxBlur(Float32Array.from(this.cliff, (v) => v / 255), this.mw, this.mh, Math.round(MASK * 0.25), 1);
    for (let p = 0; p < n; p++) {
      this.coast[p * 4] = near[p]! * 255;
      this.coast[p * 4 + 1] = far[p]! * 255;
      this.coast[p * 4 + 2] = cliff[p]! * 255;
      this.coast[p * 4 + 3] = 255;
    }
    this.coastSource?.update();
    this.coastDirty = false;
  }

  /** Os modelos de começo: uma ilha no mar, ou um campo com estrada. */
  private generate(kind: "ilha" | "campo") {
    const n = noise2(`${kind}-${Math.floor(this.rand() * 1e6)}`);
    const m = noise2(`manchas-${Math.floor(this.rand() * 1e6)}`);
    const { mw, mh } = this;
    for (let y = 0; y < mh; y++)
      for (let x = 0; x < mw; x++) {
        const o = (y * mw + x) * 4;
        const u = x / mw;
        const v = y / mh;
        let landV = 1;
        if (kind === "ilha") {
          const d = Math.hypot((u - 0.5) / 0.42, (v - 0.5) / 0.4);
          landV = smoothstep(0.42, 0.58, fbm(n, u * 5, v * 5, 4) * 0.55 + (1 - d) * 0.75);
        }
        // Estrada de terra serpenteando (no campo) ou uma clareira (na ilha).
        const road = kind === "campo" ? 1 - smoothstep(0.02, 0.05, Math.abs(v - 0.5 - Math.sin(u * 6.3) * 0.12 - (fbm(m, u * 3, 9, 2) - 0.5) * 0.1)) : 1 - smoothstep(0.08, 0.14, Math.hypot(u - 0.52, v - 0.5));
        const dirt = road * landV;
        this.weights[o] = (landV - dirt) * 255;
        this.weights[o + 1] = 0;
        this.weights[o + 2] = dirt * 255;
        this.weights[o + 3] = 0;
      }
    // Árvores e detalhes onde é grama, longe da estrada/clareira.
    const isGrass = (x: number, y: number) => {
      const p = (Math.floor(y / WS) * mw + Math.floor(x / WS)) * 4;
      return this.weights[p]! + this.weights[p + 1]! > 230 && this.weights[p + 2]! < 10;
    };
    const W = this.cols * CELL;
    const H = this.rows * CELL;
    const treeNoise = noise2(`arvores-${Math.floor(this.rand() * 1e6)}`);
    for (let i = 0; i < 600 && this.objects.length < 70; i++) {
      const x = this.rand() * W;
      const y = this.rand() * H;
      if (!isGrass(x, y) || fbm(treeNoise, (x / W) * 4, (y / H) * 4, 2) < 0.52) continue;
      if (this.objects.some((o) => Math.hypot(o.x - x, o.y - y) < CELL * 2.1)) continue;
      this.objects.push({ id: this.nextId++, asset: "carvalho", x, y, rot: this.rand() * Math.PI * 2, scale: 0.8 + this.rand() * 0.35 });
    }
    for (let i = 0; i < 400; i++) {
      const x = this.rand() * W;
      const y = this.rand() * H;
      if (!isGrass(x, y)) continue;
      const ids = DETAIL_SETS.misto!.ids;
      this.objects.push({ id: this.nextId++, asset: ids[Math.floor(this.rand() * ids.length)]!, x, y, rot: this.rand() * Math.PI * 2, scale: 0.7 + this.rand() * 0.6 });
    }
    // Na ilha, uma cabana e a carroça na clareira.
    if (kind === "ilha") {
      this.objects = this.objects.filter((o) => Math.hypot(o.x - W * 0.52, o.y - H * 0.5) > CELL * 3.5 || assetById(o.asset)?.kind === "detalhe");
      this.objects.push({ id: this.nextId++, asset: "cabana", x: W * 0.47, y: H * 0.47, rot: -0.2, scale: 1 });
      this.objects.push({ id: this.nextId++, asset: "carroca", x: W * 0.58, y: H * 0.56, rot: 1.1, scale: 1 });
    }
  }

  // ───────────────────────────── A luz ─────────────────────────────
  //
  // Duas partes:
  // - Chão, tufos, sombras e objetos baixos: um "mapa de luz" do tamanho do mapa (em pontos de 16 px), pintado a
  //   cada quadro com a cor do ambiente e os brilhos das luzes, e posto por cima deles multiplicando as cores.
  // - Telhados e copas (as camadas de cima): só a luz do ambiente e a dos lampiões altos, pela cor de cada um.
  //   Assim uma tocha no chão não ilumina o telhado.

  /**
   * Um andar (criado na primeira vez que é pedido, com todos os de baixo). De baixo para cima, dentro dele: o véu
   * (andares de cima), tufos, piso e paredes das casas, sombras, (mapa de luz), objetos, chamas, telhados,
   * construções prontas e copas.
   */
  private levelAt(k: number): Level {
    const P = this.P;
    while (this.levels.length <= k) {
      const n = this.levels.length;
      const houses = n === 0 ? this.houseLayer : this.houseLayer.spawn();
      const layers = { detalhe: new P.Container(), sombras: new P.Container(), objeto: new P.Container(), estrutura: new P.Container(), arvore: new P.Container() };
      const L: Level = { root: new P.Container(), veil: new P.Graphics(), houses, layers, flameUnder: new P.Container(), flameLayer: new P.Container(), light: null };
      L.veil.visible = false;
      L.root.addChild(L.veil, layers.detalhe, houses.floors, houses.walls, houses.shadows, layers.sombras, L.flameUnder, layers.objeto, L.flameLayer, houses.roofs, layers.estrutura, layers.arvore);
      this.levelsRoot.addChild(L.root);
      this.levels.push(L);
      if (this.glow && this.cols) this.makeLevelLight(L, n);
    }
    return this.levels[k]!;
  }

  /** Mostra os andares até o editado (os de cima somem) e escurece um pouco os de baixo quando não é o térreo. */
  private applyLevelView(all = this.viewAll) {
    const top = this.viewTop(all);
    this.levels.forEach((L, k) => {
      L.root.visible = k <= top;
      L.veil.visible = !all && k === top && k > 0;
    });
  }

  /** O andar mais alto que aparece: o editado, ou todos (na imagem exportada). */
  private viewTop(all = this.viewAll) {
    return all ? this.levels.length - 1 : this.level;
  }

  /** Cria (ou recria, ao mudar o tamanho do mapa) o mapa de luz de cada andar. */
  private makeLightmap() {
    this.glows.forEach((g) => {
      g.sprite.destroy();
      g.mask.destroy();
    });
    this.glows.clear();
    this.levels.forEach((L, k) => this.makeLevelLight(L, k));
    this.syncLights();
  }

  /** O mapa de luz de um andar, entre o chão (e as paredes) e os objetos. */
  private makeLevelLight(L: Level, k: number) {
    const P = this.P;
    if (L.light) {
      L.light.overlay.destroy();
      L.light.rt.destroy(true);
      L.light.scene.destroy({ children: true });
      L.light.area?.destroy();
    }
    const rt = P.RenderTexture.create({ width: (this.cols * CELL) / LM, height: (this.rows * CELL) / LM, scaleMode: "linear" });
    const overlay = new P.Sprite(rt);
    overlay.scale.set(LM);
    overlay.blendMode = "multiply";
    const scene = new P.Container();
    // Desfoque leve: tira o serrilhado das bordas (o mapa de luz é 16× menor que a arte) e dá meia-sombra às sombras.
    // O filtro soma (add) o resultado ao ambiente, como os brilhos faziam sem ele.
    const blur = new P.BlurFilter({ strength: 1.5, quality: 3 });
    blur.blendMode = "add";
    scene.filters = [blur];
    // Andar de cima: o escuro só vale onde há piso dele (senão escureceria de novo o andar de baixo).
    let area: PIXI.Graphics | null = null;
    if (k > 0) {
      area = new P.Graphics();
      overlay.mask = area;
      L.root.addChild(area);
    }
    L.light = { scene, rt, overlay, area };
    L.root.addChildAt(overlay, L.root.getChildIndex(L.flameUnder));
  }

  /** Os valores de uma luz: os dela, os do objeto em que está presa (altura) ou os do tipo. */
  private lightProps(l: MapLight) {
    const def = lightById(l.kind)!;
    const host = l.attachedTo === undefined ? undefined : this.objects.find((o) => o.id === l.attachedTo);
    const height = l.height ?? (host ? this.hostLight(host, l)?.height : undefined) ?? (host ? this.objectHeight(host) : def.height);
    // A luz que vem com uma peça de tingir (o cristal) tem a cor da peça; pureza mistura a cor com o branco.
    const tinted = l.owned && host?.tint !== undefined && assetById(host.asset)?.tint !== undefined;
    const base = l.color ?? (tinted ? host!.tint! : def.color);
    const sat = l.saturation ?? 1;
    const mixc = (v: number) => Math.round(255 - (255 - v) * sat);
    const color = (mixc(base >> 16) << 16) | (mixc((base >> 8) & 255) << 8) | mixc(base & 255);
    return { def, height, radius: (l.radius ?? def.radius) * CELL, color, intensity: l.intensity ?? 1 };
  }
  private lightValues(): PaintStatus["lightValues"] {
    const l = this.lights.find((x) => x.id === this.selectedLight);
    if (!l || !lightById(l.kind)) return null;
    const p = this.lightProps(l);
    return { height: p.height, radius: p.radius / CELL, color: l.color ?? p.def.color, intensity: p.intensity, saturation: l.saturation ?? 1, flame: !!p.def.flame && l.flame !== false, attached: l.attachedTo !== undefined };
  }
  /**
   * A luz que o estado da peça define (ponto em frações da imagem e altura), para as luzes `owned`; a altura acompanha
   * a altura que o mestre deu ao objeto.
   */
  private hostLight(host: MapObject, l: MapLight) {
    if (!l.owned) return null;
    const def = assetById(host.asset);
    const pl = def ? pieceState(def, host.state).light : null;
    if (!def || !pl) return null;
    const scale = host.height === undefined ? 1 : host.height / pieceState(def, host.state).height;
    return { x: pl.x ?? 0, y: pl.y ?? 0, height: pl.height === undefined ? undefined : pl.height * scale };
  }
  /** Onde fica a luz presa: no ponto que o estado diz (girado com o objeto) ou no centro dele. */
  private hostPoint(host: MapObject, l: MapLight): [number, number] {
    const hl = this.hostLight(host, l);
    const s = this.spriteOf(host);
    const def = assetById(host.asset);
    if (!hl || !s || !def || (hl.x === 0 && hl.y === 0)) return [host.x, host.y];
    const w = def.size * CELL * host.scale;
    const lx = hl.x * w;
    const ly = (hl.y * w * s.tex.height) / s.tex.width;
    const c = Math.cos(host.rot);
    const sn = Math.sin(host.rot);
    return [host.x + lx * c - ly * sn, host.y + lx * sn + ly * c];
  }
  /** Troca as luzes que vêm do estado da peça (tira as antigas, põe a do estado atual). */
  private ownLights(o: MapObject) {
    this.lights = this.lights.filter((l) => !(l.owned && l.attachedTo === o.id));
    const def = assetById(o.asset);
    const pl = def ? pieceState(def, o.state).light : null;
    if (pl && lightById(pl.kind)) {
      const l: MapLight = { id: this.nextId++, kind: pl.kind, x: o.x, y: o.y, attachedTo: o.id, owned: true, color: pl.color, flame: pl.flame, ...(o.level ? { level: o.level } : {}) };
      [l.x, l.y] = this.hostPoint(o, l);
      this.lights.push(l);
    }
    this.syncLights();
  }

  /**
   * O desenho da chama de uma luz: a chama pintada (fogueira, na cor dela) ou a cinza, que a cor da luz tinge (a
   * tocha laranja, a mágica azul, qualquer cor escolhida).
   */
  private flameArt(l: MapLight, color: number): { key: string; tint: number } | null {
    const def = lightById(l.kind);
    if (!def?.flame || l.flame === false) return null;
    const own = l.color === undefined && (l.saturation ?? 1) === 1;
    const f = def.flame;
    return own && !f.tinted ? { key: `chama:${f.art}:cor`, tint: 0xffffff } : { key: `chama:${f.art}:cinza`, tint: color };
  }
  private objectHeight(o: MapObject) {
    const def = assetById(o.asset);
    return o.height ?? (def ? pieceState(def, o.state).height : 1);
  }
  /** O desenho de um objeto no estado em que ele está. */
  private spriteOf(o: MapObject) {
    const def = assetById(o.asset);
    return def ? this.sprites.get(`${o.asset}:${pieceState(def, o.state).id}`) : undefined;
  }
  /** Os volumes do objeto no estado dele, com a altura que o mestre deu (baixo e cima na mesma proporção). */
  private objectVolumes(o: MapObject) {
    const def = assetById(o.asset);
    if (!def) return [];
    const st = pieceState(def, o.state);
    return scaleVolumes(st.volumes, o.height === undefined ? 1 : o.height / st.height);
  }

  /** Um brilho (sprite do degradê, recortado pelo que a luz alcança) para cada luz. */
  private syncLights() {
    if (!this.glow || !this.levels[0]?.light) return;
    for (const [id, g] of this.glows) {
      if (this.lights.some((l) => l.id === id)) continue;
      g.sprite.destroy();
      g.mask.destroy();
      this.glows.delete(id);
    }
    for (const l of this.lights) {
      const def = lightById(l.kind);
      if (!def) continue;
      let g = this.glows.get(l.id);
      if (!g) {
        const sprite = new this.P.Sprite(this.glow);
        sprite.anchor.set(0.5);
        sprite.blendMode = "add";
        const mask = new this.P.Graphics();
        sprite.mask = mask;
        this.levelAt(lvl(l)).light?.scene.addChild(sprite, mask);
        g = { sprite, mask };
        this.glows.set(l.id, g);
      }
      g.sprite.tint = this.lightProps(l).color;
      g.sprite.position.set(l.x / LM, l.y / LM);
    }
    this.occlusionDirty = true;
    // Os desenhos: a base fica com os objetos (escurece à noite); a chama, acima da escuridão (fogo brilha).
    for (const [id, f] of this.flames) {
      if (this.lights.some((l) => l.id === id)) continue;
      f.flame?.destroy();
      f.base?.destroy();
      this.flames.delete(id);
    }
    for (const l of this.lights) {
      const def = lightById(l.kind);
      if (!def) continue;
      const flameArt = this.flameArt(l, this.lightProps(l).color);
      const key = flameArt?.key ?? null;
      let f = this.flames.get(l.id);
      // Mudou a chama (outra cor, ou escondida): refaz o desenho.
      if (f && f.key !== key) {
        f.flame?.destroy();
        f.base?.destroy();
        this.flames.delete(l.id);
        f = undefined;
      }
      if (!f) {
        const make = (k: string | null, parent: PIXI.Container) => {
          const tex = k ? this.fires.get(k) : undefined;
          if (!tex) return null;
          const sp = new this.P.Sprite(tex);
          sp.anchor.set(0.5);
          parent.addChild(sp);
          return sp;
        };
        f = { base: make(def.logs && l.flame !== false && l.attachedTo === undefined ? "lenha" : null, this.levelAt(lvl(l)).layers.objeto), flame: make(key, this.levelAt(lvl(l)).flameLayer), key };
        this.flames.set(l.id, f);
      }
      if (f.base) {
        f.base.position.set(l.x, l.y);
        f.base.scale.set((1.4 * CELL) / f.base.texture.width);
      }
      if (f.flame && flameArt) f.flame.tint = flameArt.tint;
      if (f.flame && def.flame) {
        f.flame.position.set(l.x, l.y);
        f.flame.scale.set((def.flame.size * CELL) / f.flame.texture.width);
      }
    }
  }

  /**
   * Os obstáculos para uma luz a `height` metros: as paredes das casas (janela e porta aberta são vãos), e os objetos
   * mais altos que a luz (as rodas da carroça, o tronco da árvore, a cabana pronta).
   */
  private blockersFor(height: number, lx: number, ly: number, level: number, except?: number): Segment[] {
    const out: Segment[] = [];
    // A parede tem espessura: a linha que bloqueia fica na face de LÁ (longe da luz), para a parede inteira receber a
    // luz do lado de cá. Nas quinas, a linha passa um pouco da ponta para não abrir fresta.
    // Pela altura: abaixo do alto da parede, bloqueia a parede; entre o alto da parede e a cumeeira, o telhado (a
    // construção inteira, com o beiral); acima da cumeeira, a luz passa por cima. Janela e porta aberta são vãos.
    for (const h of this.houses) {
      if (lvl(h) !== level) continue;
      const d = houseDims(h);
      if (height >= d.ridge) continue;
      if (height >= d.wallTop) {
        if (!hasRoof(h)) continue;
        const e = offsetOutline(h.outline, d.eave).map(([x, y]) => [x * CELL, y * CELL] as const);
        e.forEach((p, i) => out.push([p[0], p[1], e[(i + 1) % e.length]![0], e[(i + 1) % e.length]![1]]));
        continue;
      }
      const half = d.wallThickness / 2;
      for (const run of wallRuns(h)) {
        if (run.opening && (run.opening.kind === "janela" || run.opening.aberta)) continue;
        for (const sg of runSegments(h, run.from, run.to)) {
          const len = Math.hypot(sg.b[0] - sg.a[0], sg.b[1] - sg.a[1]) || 1;
          const dir = [(sg.b[0] - sg.a[0]) / len, (sg.b[1] - sg.a[1]) / len] as const;
          const n = [-dir[1], dir[0]] as const;
          // A face longe da luz.
          const side = (lx / CELL - sg.a[0]) * n[0] + (ly / CELL - sg.a[1]) * n[1] > 0 ? -half : half;
          const ea = sg.cornerA ? half : 0;
          const eb = sg.cornerB ? half : 0;
          const ax = sg.a[0] - dir[0] * ea + n[0] * side;
          const ay = sg.a[1] - dir[1] * ea + n[1] * side;
          const bx = sg.b[0] + dir[0] * eb + n[0] * side;
          const by = sg.b[1] + dir[1] * eb + n[1] * side;
          out.push([ax * CELL, ay * CELL, bx * CELL, by * CELL]);
        }
      }
    }
    // As cercas (e outros caminhos com altura) bloqueiam a luz mais baixa que elas.
    for (const p of this.paths) {
      const h = pathById(p.kind)?.height;
      if (h === undefined || lvl(p) !== level || height >= h) continue;
      for (let i = 0; i < p.points.length - 1; i++) out.push([...p.points[i]!, ...p.points[i + 1]!] as Segment);
    }
    // Os volumes dos objetos que estão na altura da luz (a luz acima ou abaixo de um volume passa). O objeto em que a
    // luz está presa não conta: ela está nele (a lanterna pendurada dentro da copa).
    for (const o of this.objects) {
      if (o.id === except || lvl(o) !== level) continue;
      const def = assetById(o.asset);
      const tex = this.spriteOf(o)?.tex;
      if (!def || !tex) continue;
      const w = def.size * CELL * o.scale;
      const at = { x: o.x, y: o.y, rot: o.rot, w, h: (w * tex.height) / tex.width };
      for (const v of this.objectVolumes(o)) if (blocks(v, height)) out.push(...volumeSegments(v, at));
    }
    return out;
  }

  /** Recalcula o que cada luz alcança, recorta o brilho e refaz a cor dos objetos e telhados. */
  private updateOcclusion() {
    this.occlusionDirty = false;
    for (const l of this.lights) {
      if (!lightById(l.kind)) continue;
      const { height, radius } = this.lightProps(l);
      const poly = visibilityPolygon(l.x, l.y, radius, this.blockersFor(height, l.x, l.y, lvl(l), l.attachedTo));
      this.reach.set(l.id, poly);
      const g = this.glows.get(l.id);
      if (g) g.mask.clear().poly(poly.map((v) => v / LM), true).fill(0xffffff);
    }
    for (const id of [...this.reach.keys()]) if (!this.lights.some((l) => l.id === id)) this.reach.delete(id);
    for (const o of this.objects) this.placeShown(o);
    this.tintPaths();
    this.tintFlameBases();
    // A chama debaixo de algo mais alto que ela fica escondida por ele (o brilho no chão continua aparecendo).
    for (const l of this.lights) {
      const fl = this.flames.get(l.id)?.flame;
      if (!fl) continue;
      const under = this.coveredAt(l.x, l.y, this.lightProps(l).height, lvl(l), l.attachedTo);
      const L = this.levelAt(lvl(l));
      const parent = under ? L.flameUnder : L.flameLayer;
      if (fl.parent !== parent) parent.addChild(fl);
    }
    this.drawHousesNow();
  }

  /** Se há um objeto mais alto que `height` cobrindo o ponto (a luz presa nele não conta: ela está em cima dele). */
  private coveredAt(x: number, y: number, height: number, level: number, except?: number) {
    return this.objects.some((o) => o.id !== except && lvl(o) === level && this.objectHeight(o) > height && this.covers(o, x, y));
  }
  /** O objeto solto (carroça, poste; não árvore nem construção) mais de cima no ponto: onde uma luz pode ficar presa. */
  private objectUnder(x: number, y: number) {
    return [...this.objects].reverse().find((o) => lvl(o) === this.level && assetById(o.asset)?.kind === "objeto" && this.covers(o, x, y));
  }
  /** O ponto cai no miolo da imagem do objeto (80% do retângulo, girado com ele)? */
  private covers(o: MapObject, x: number, y: number) {
    const def = assetById(o.asset);
    const tex = this.spriteOf(o)?.tex;
    if (!def || !tex || def.kind === "detalhe") return false;
    const w = def.size * CELL * o.scale;
    const h = (w * tex.height) / tex.width;
    // O ponto no sistema do objeto (desfazendo o giro).
    const dx = x - o.x;
    const dy = y - o.y;
    const c = Math.cos(-o.rot);
    const sn = Math.sin(-o.rot);
    return Math.abs(dx * c - dy * sn) < w * 0.4 && Math.abs(dx * sn + dy * c) < h * 0.4;
  }

  /**
   * A luz que chega no topo de algo a `height` metros (do piso do andar `level`) num ponto: o ambiente mais as luzes
   * MAIS ALTAS que ele que alcançam aquele ponto (sem parede no caminho). Luz de um andar de baixo conta se for mais
   * alta que o ponto contando os andares (o lampião de 8 m no térreo ilumina o telhado do primeiro andar).
   */
  private lightAt(x: number, y: number, height: number, level = 0): [number, number, number] {
    const c: [number, number, number] = [...this.day.ambient];
    for (const l of this.lights) {
      const lp = lightById(l.kind) ? this.lightProps(l) : null;
      if (!lp || lvl(l) > level || lvl(l) * LEVEL_HEIGHT + lp.height < level * LEVEL_HEIGHT + height) continue;
      const f = falloff(Math.hypot(l.x - x, l.y - y), lp.radius);
      if (f <= 0) continue;
      const poly = this.reach.get(l.id);
      if (lvl(l) === level && poly && !insidePolygon(x, y, poly)) continue;
      const k = f * lp.intensity;
      c[0] += ((lp.color >> 16) / 255) * k;
      c[1] += (((lp.color >> 8) & 255) / 255) * k;
      c[2] += ((lp.color & 255) / 255) * k;
    }
    return [Math.min(1, c[0]), Math.min(1, c[1]), Math.min(1, c[2])];
  }

  /** A lenha das fogueiras recebe a luz como objeto baixo. */
  private tintFlameBases() {
    for (const l of this.lights) {
      const base = this.flames.get(l.id)?.base;
      if (!base) continue;
      const [r, g, b] = this.lightAt(l.x, l.y, 0.2, lvl(l));
      base.tint = (Math.round(r * 255) << 16) | (Math.round(g * 255) << 8) | Math.round(b * 255);
    }
  }

  /** A cada quadro: pinta o mapa de luz (o ambiente e os brilhos, com o tremido das chamas). */
  private renderLights(time: number) {
    if (!this.levels[0]?.light) return;
    if (this.occlusionDirty) this.updateOcclusion();
    for (const l of this.lights) {
      const def = lightById(l.kind);
      const sp = this.glows.get(l.id)?.sprite;
      if (!def || !sp) continue;
      // Presa a um objeto: anda junto (o objeto pode estar sendo arrastado).
      const host = l.attachedTo === undefined ? undefined : this.objects.find((o) => o.id === l.attachedTo);
      if (host) {
        const [px, py] = this.hostPoint(host, l);
        if (px !== l.x || py !== l.y) {
          l.x = px;
          l.y = py;
          this.syncLights();
        }
      }
      const props = this.lightProps(l);
      const base = (props.radius * 2) / LM / 128;
      // Chama: o tamanho e a força oscilam de leve, cada luz no seu ritmo.
      const f = def.flicker ? 1 + 0.05 * Math.sin(time * 9 + l.id * 1.7) + 0.03 * Math.sin(time * 23 + l.id) : 1;
      sp.scale.set(base * f);
      sp.alpha = props.intensity * (def.flicker ? 0.92 + 0.08 * Math.sin(time * 13 + l.id * 3.1) : 1);
      // A chama dança: cresce e encolhe um pouco e balança de leve, cada uma no seu ritmo.
      const fl = this.flames.get(l.id)?.flame;
      if (fl && def.flame) {
        const k = (def.flame.size * CELL) / fl.texture.width;
        fl.scale.set(k * (1 + 0.07 * Math.sin(time * 11 + l.id * 2.3)), k * (1 + 0.09 * Math.sin(time * 8.5 + l.id)));
        fl.rotation = 0.08 * Math.sin(time * 6.2 + l.id * 1.3);
      }
    }
    const [r, g, b] = this.day.ambient;
    // Todos os andares, mesmo os escondidos: a imagem exportada mostra todos de uma vez.
    for (const L of this.levels) if (L.light) this.app.renderer.render({ container: L.light.scene, target: L.light.rt, clear: true, clearColor: [r, g, b, 1] });
  }

  /** Muda a hora do dia (0 a 24): ambiente, sombras e a luz nos telhados. */
  setTime(hour: number) {
    this.hour = hour;
    this.day = dayLight(hour);
    this.occlusionDirty = true;
    clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => this.save(), 800);
  }
  // ── Casas ──
  setHouseMode(m: HouseMode) {
    this.houseMode = m;
  }
  /** Os materiais das próximas casas (e da selecionada, se houver). */
  setHouseMaterials(floor: string, roof: string, wall: string) {
    this.floorMat = floor;
    this.roofMat = roof;
    this.wallMat = wall;
    const h = this.houses.find((x) => x.id === this.selectedHouse);
    if (h && (h.floor !== floor || h.roof !== roof || (h.wall ?? WALLS[0]!.id) !== wall)) {
      this.pushUndo();
      this.houses = this.houses.map((x) => (x.id === h.id ? { ...x, floor, roof, wall } : x));
      this.redrawHouses();
      this.changed();
    }
  }
  /**
   * As medidas das próximas casas e da selecionada. Não guarda para desfazer a cada passo do controle deslizante: a
   * interface chama checkpoint() no começo do gesto.
   */
  setHouseShape(shape: HouseShape) {
    this.houseShape = shape;
    const h = this.houses.find((x) => x.id === this.selectedHouse);
    if (!h) return;
    const { battlements, ...dims } = shape;
    const d = houseDims(h);
    const same = (Object.keys(dims) as Array<keyof typeof dims>).every((k) => (h[k] ?? d[k]) === dims[k]) && !!h.battlements === battlements;
    if (same) return;
    this.houses = this.houses.map((x) => (x.id === h.id ? withBattlements({ ...x, ...dims }, battlements) : x));
    this.redrawHouses();
    this.changed();
  }
  /** O formato das próximas construções. Trocar no meio de uma livre ou muralha descarta os pontos clicados. */
  setHouseForm(form: HouseForm) {
    this.houseForm = form;
    this.cancelDraft();
  }
  setSnap(snap: Snap) {
    this.snap = snap;
  }
  /** A largura das próximas portas (1 a 3 quadrados). */
  setDoorWidth(w: number) {
    this.doorWidth = Math.max(1, Math.min(3, Math.round(w)));
  }
  /** Gira a construção selecionada em volta do meio dela (em graus; horário). */
  rotateSelectedHouse(deg: number) {
    const h = this.houses.find((x) => x.id === this.selectedHouse);
    if (!h) return;
    this.pushUndo();
    const c = h.open ? midpoint(h.outline) : centroid(h.outline);
    const outline = cleanOutline(rotate(h.outline, (deg * Math.PI) / 180, c), !h.open);
    this.houses = this.houses.map((x) => (x.id === h.id ? { ...x, outline } : x));
    this.redrawHouses();
    this.changed();
  }
  /** Tira a seleção da construção (os modelos do painel valem para as próximas, não para a selecionada). */
  deselectHouse() {
    if (this.selectedHouse === null) return;
    this.selectedHouse = null;
    this.redrawHouses();
    this.emit();
  }
  /** Desiste da construção livre ou da muralha que está sendo clicada. */
  cancelDraft() {
    if (!this.draft.length) return;
    this.draft = [];
    this.emit();
  }
  /** Termina a construção livre (fecha) ou a muralha (aberta) com os pontos já clicados. */
  finishDraft() {
    const open = this.houseForm === "muralha";
    const pts = this.draft;
    this.draft = [];
    this.emit();
    if (pts.length < (open ? 2 : 3)) return;
    const outline = cleanOutline(pts.slice(0, MAX_EDGES), !open);
    if (outline.length < (open ? 2 : 3)) return;
    this.addHouse(outline, open);
  }
  /** Põe uma construção nova com o contorno dado e as medidas e materiais escolhidos no painel. */
  private addHouse(outline: Array<[number, number]>, open: boolean) {
    this.pushUndo();
    const { battlements, ...dims } = this.houseShape;
    const h: House = withBattlements(
      { id: this.nextId++, outline, ...(open ? { open: true } : {}), floor: this.floorMat, roof: this.roofMat, wall: this.wallMat, colors: { ...this.houseColors }, ...dims, openings: [], ...(this.level ? { level: this.level } : {}) },
      battlements,
    );
    this.houses.push(h);
    // O que estava no terreno (árvores, tufos, objetos) sai: ninguém constrói em cima de um carvalho. Muralha: o que
    // está em cima da linha.
    const under = (x: number, y: number) => (open ? houseAt([h], [x / CELL, y / CELL]) !== null : contains(outline, [x / CELL, y / CELL]));
    this.removeObjects((o) => lvl(o) === this.level && under(o.x, o.y));
    this.selectedHouse = h.id;
    this.redrawHouses();
    this.changed();
  }
  /** As cores dos materiais (sem cor: a natural) das próximas casas e da selecionada. */
  setHouseColors(colors: NonNullable<House["colors"]>) {
    this.houseColors = colors;
    const h = this.houses.find((x) => x.id === this.selectedHouse);
    if (h && JSON.stringify(h.colors ?? {}) !== JSON.stringify(colors)) {
      this.pushUndo();
      this.houses = this.houses.map((x) => (x.id === h.id ? { ...x, colors } : x));
      this.redrawHouses();
      this.changed();
    }
  }
  setShowRoofs(on: boolean) {
    this.showRoofs = on;
    this.redrawHouses();
  }
  deleteSelectedHouse() {
    const id = this.selectedHouse;
    if (id === null) return;
    this.pushUndo();
    this.houses = this.houses.filter((h) => h.id !== id);
    this.selectedHouse = null;
    this.redrawHouses();
    this.changed();
  }
  /** Redesenha as casas (o telhado da que está sendo editada some, para ver dentro). */
  private redrawHouses() {
    this.drawHousesNow();
    // Paredes e portas mudam o que as luzes alcançam.
    this.occlusionDirty = true;
  }
  private drawHousesNow() {
    const top = Math.max(0, ...this.houses.map(lvl), ...this.objects.map(lvl), ...this.lights.map(lvl));
    this.levelAt(top);
    const closed = this.houses.filter((h) => !h.open);
    const flatTop = (h: House) => ["laje", "ameias"].includes(houseDims(h).roofShape);
    this.levels.forEach((L, k) => {
      const mine = this.houses.filter((h) => lvl(h) === k);
      // Construção com outra em cima (no andar seguinte): o telhado vira laje, que é o chão de quem está em cima.
      const above = closed.filter((h) => lvl(h) === k + 1);
      const covered = new Set(mine.filter((h) => !h.open && above.some((u) => overlaps(h.outline, u.outline))).map((h) => h.id));
      // Com o andar de cima à vista, as lajes deste são o chão dele: quem as ilumina é o mapa de luz de lá.
      const upperShown = k + 1 <= this.viewTop() && k + 1 < this.levels.length;
      const litAbove = new Set(upperShown ? mine.filter((h) => covered.has(h.id) || flatTop(h)).map((h) => h.id) : []);
      // "Mostrar os telhados" e o telhado que some na edição valem só no andar editado: os de baixo são vistos de
      // cima (o telhado deles, ou a laje, é o que aparece).
      const editingHere = k === this.viewTop();
      L.houses.draw(mine, {
        hideRoof: editingHere && this.tool === "casa" ? this.selectedHouse : null,
        showRoofs: editingHere ? this.showRoofs : true,
        day: this.day,
        covered,
        litAbove,
        highLight: (x, y, height) => this.lightAt(x, y, height, k),
        renderer: this.app.renderer,
        cols: this.cols,
        rows: this.rows,
      });
      // A área com piso deste andar (as construções dele e as lajes e cobertas do andar de baixo): onde vale o mapa
      // de luz dele, e onde o véu não escurece.
      const floorArea = [...mine.filter((h) => !h.open), ...closed.filter((h) => lvl(h) === k - 1 && (flatTop(h) || closed.some((u) => lvl(u) === k && overlaps(h.outline, u.outline))))];
      const poly = (h: House) => h.outline.flatMap(([x, y]) => [x * CELL, y * CELL]);
      const area = L.light?.area;
      if (area) {
        area.clear();
        for (const h of floorArea) area.poly(poly(h), true);
        area.fill(0xffffff);
      }
      L.veil.clear().rect(0, 0, this.cols * CELL, this.rows * CELL).fill({ color: 0x05070a, alpha: 0.45 });
      for (const h of floorArea) L.veil.poly(poly(h), true).cut();
    });
    this.applyLevelView();
  }
  /**
   * Um retângulo encaixado na grade a partir de dois pontos (em pixels da arte), dentro do mapa: a área da imagem.
   * Na grade quadrada, nas linhas dela (a imagem que vai para a Mesa começa numa linha); nas outras, nos quadrados.
   */
  private gridRect(a: [number, number], b: [number, number]) {
    const g = this.gridCfg.kind === "quadrada" ? this.gridCfg : GRID_DEFAULT;
    const [x0, y0] = snapPoint(g, [Math.min(a[0], b[0]) / CELL, Math.min(a[1], b[1]) / CELL], "grade");
    const [x1, y1] = snapPoint(g, [Math.max(a[0], b[0]) / CELL, Math.max(a[1], b[1]) / CELL], "grade");
    const cx0 = Math.max(0, x0);
    const cy0 = Math.max(0, y0);
    return { x: cx0, y: cy0, w: Math.min(this.cols, x1) - cx0, h: Math.min(this.rows, y1) - cy0 };
  }
  /** O contorno da construção nova arrastando uma caixa (em pixels da arte), no formato escolhido e encaixado. */
  private boxOutline(a: [number, number], b: [number, number]): Array<[number, number]> | null {
    const p = this.snapHere([Math.min(a[0], b[0]) / CELL, Math.min(a[1], b[1]) / CELL]);
    const q = this.snapHere([Math.max(a[0], b[0]) / CELL, Math.max(a[1], b[1]) / CELL]);
    // Pequena demais (menos de meio quadrado de lado): não vale.
    if (q[0] - p[0] < 0.5 || q[1] - p[1] < 0.5) return null;
    const [x0, y0, x1, y1] = [p[0], p[1], q[0], q[1]];
    if (this.houseForm === "L") {
      // O braço: metade do lado menor, no passo do encaixe (para os lados de dentro também caírem na grade).
      const step = this.snap === "livre" ? 0 : gridStep(this.gridCfg) / (this.snap === "meia" ? 2 : 1);
      const half = Math.min(x1 - x0, y1 - y0) / 2;
      return lShape(x0, y0, x1, y1, step ? Math.max(step, Math.round(half / step) * step) : half);
    }
    if (this.houseForm === "redonda") return ellipseShape(x0, y0, x1, y1);
    if (this.houseForm === "oitavado") return octagonShape(x0, y0, x1, y1);
    return rectShape(x0, y0, x1, y1);
  }
  /**
   * Os pontos de edição de uma construção: as quinas (arrastar muda o formato) e o meio de cada lado (arrastar cria
   * uma quina ali). A redonda (muitos lados) não tem: só muda de lugar e gira.
   */
  private handles(h: House): Array<{ p: [number, number]; index: number; insert?: number }> {
    if (h.outline.length > 16) return [];
    const n = h.outline.length;
    const out: Array<{ p: [number, number]; index: number; insert?: number }> = h.outline.map((p, i) => ({ p, index: i }));
    for (let i = 0; i < (h.open ? n - 1 : n); i++) {
      const a = h.outline[i]!;
      const b = h.outline[(i + 1) % n]!;
      out.push({ p: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], index: i + 1, insert: i + 1 });
    }
    return out;
  }
  /** O ponto de edição sob o ponteiro (em pixels da arte), com folga de uns 10 pixels de tela. As quinas primeiro. */
  private handleAt(h: House, w: [number, number]) {
    const reach = 10 / this.view.scale.x;
    let best: { p: [number, number]; index: number; insert?: number } | null = null;
    let bd = reach;
    for (const hd of this.handles(h)) {
      const d = Math.hypot(hd.p[0] * CELL - w[0], hd.p[1] * CELL - w[1]) + (hd.insert === undefined ? 0 : 0.01);
      if (d < bd) {
        bd = d;
        best = hd;
      }
    }
    return best;
  }
  /** Onde a porta ou a janela entraria, perto do ponteiro (em pixels da arte): a construção, a posição e a largura. */
  private openingHere(w: [number, number]): { house: House; at: number; width: number } | null {
    const q: [number, number] = [w[0] / CELL, w[1] / CELL];
    for (const h of [...this.houses].reverse()) {
      if (lvl(h) !== this.level) continue;
      const s = nearestWall(h, q);
      if (s === null) continue;
      const width = this.houseMode === "janela" ? 1 : this.doorWidth;
      return { house: h, at: openingSpot(h, s, width, this.snap !== "livre"), width };
    }
    return null;
  }
  /** Um ponto (em quadrados) encaixado do jeito escolhido no painel. */
  private snapHere(q: [number, number]): [number, number] {
    return snapPoint(this.gridCfg, q, this.snap);
  }

  /** A hora guardada com o mapa (o painel começa nela). */
  get currentHour() {
    return this.hour;
  }
  setLightKind(kind: string) {
    if (lightById(kind)) this.lightKind = kind;
  }
  /** Variação do pincel de árvores e de detalhes: tamanho e cor (0 a 1). */
  setVariation(size: number, color: number) {
    this.sizeVar = size;
    this.colorVar = color;
  }
  /** Guarda o estado para desfazer antes de mexer num controle deslizante (uma vez por gesto, não a cada passo). */
  checkpoint() {
    this.pushUndo();
  }
  /** A altura (m) e o alcance (quadrados) da luz selecionada. */
  setSelectedLight(props: Partial<Pick<MapLight, "height" | "radius" | "color" | "intensity" | "saturation" | "flame">>) {
    const l = this.lights.find((x) => x.id === this.selectedLight);
    if (!l) return;
    Object.assign(l, props);
    this.syncLights();
    this.changed();
  }
  /**
   * Troca o andar em edição: os de cima somem, os de baixo ficam (um pouco escurecidos). O que se põe (objetos, luzes,
   * casas) entra neste andar, e só o que está nele dá para selecionar.
   */
  setLevel(level: number) {
    this.level = Math.max(0, Math.min(MAX_LEVELS - 1, level));
    this.levelAt(this.level);
    this.selected = null;
    this.selectedLight = null;
    this.selectedHouse = null;
    this.redrawHouses();
    this.emit();
  }
  /** Um objeto pelo id (para a interface ler o estado dele). */
  objectById(id: number) {
    return this.objects.find((o) => o.id === id);
  }
  /** Troca o estado de um objeto (a fogueira apagada, o lobo dormindo): o desenho, os volumes e a luz que vem dele. */
  setObjectState(id: number, state: string) {
    const o = this.objects.find((x) => x.id === id);
    if (!o || o.state === state) return;
    this.pushUndo();
    o.state = state;
    this.redrawObject(o);
    this.ownLights(o);
    this.changed();
  }
  /** Depois de mudar volumes ou a luz de uma peça no editor: refaz as luzes dos objetos dela e a oclusão. */
  refreshPiece(asset: string) {
    for (const o of this.objects) if (o.asset === asset) this.ownLights(o);
    this.changed();
  }
  /** O desenho do objeto de novo (outra textura), no mesmo lugar da pilha. */
  private redrawObject(o: MapObject) {
    const v = this.shown.get(o.id);
    const s = this.spriteOf(o);
    if (!v || !s) return;
    v.sprite.texture = s.tex;
    if (v.shadow && s.shadow) v.shadow.texture = s.shadow;
    this.placeShown(o);
  }
  /** A cor do objeto selecionado (multiplica a imagem; nas peças em cinza, é a cor delas). null: a cor original. */
  setSelectedTint(color: number | null) {
    const o = this.objects.find((x) => x.id === this.selected);
    if (!o) return;
    if (color === null) delete o.tint;
    else o.tint = color;
    this.placeShown(o);
    // A luz da peça (o brilho do cristal) acompanha a cor.
    this.syncLights();
    this.changed();
  }
  /** Solta a luz selecionada do objeto: ela fica onde está, com a altura que tinha. */
  detachSelectedLight() {
    const l = this.lights.find((x) => x.id === this.selectedLight);
    if (!l || l.attachedTo === undefined) return;
    this.pushUndo();
    l.height = this.lightProps(l).height;
    l.attachedTo = undefined;
    this.syncLights();
    this.changed();
  }
  /** A altura (m) do objeto selecionado: decide que luzes chegam no topo dele e de quais ele faz sombra. */
  setSelectedHeight(height: number) {
    const o = this.objects.find((x) => x.id === this.selected);
    if (!o) return;
    o.height = height;
    this.changed();
  }
  deleteSelectedLight() {
    const id = this.selectedLight;
    if (id === null) return;
    this.pushUndo();
    this.lights = this.lights.filter((l) => l.id !== id);
    this.selectedLight = null;
    this.syncLights();
    this.changed();
  }
  private lightHit(wx: number, wy: number) {
    return this.lights.find((l) => lvl(l) === this.level && Math.hypot(l.x - wx, l.y - wy) < CELL * 0.45) ?? null;
  }

  // ───────────────────────────── Os objetos ─────────────────────────────

  /**
   * Uma cor de variação: escurece um pouco e puxa de leve para o amarelo ou para o azul. Multiplicar só escurece,
   * então a variação é sempre "igual ou um pouco mais escura" (fica natural numa mata).
   */
  private randomTint(): number | undefined {
    if (this.colorVar <= 0) return undefined;
    const v = this.colorVar;
    const light = 1 - this.rand() * v;
    const warm = (this.rand() * 2 - 1) * v * 0.6; // + amarelado, − azulado
    const ch = (f: number) => Math.round(Math.min(1, Math.max(0, f)) * 255);
    return (ch(light * (1 - Math.max(0, -warm))) << 16) | (ch(light) << 8) | ch(light * (1 - Math.max(0, warm)));
  }

  private addObject(asset: string, x: number, y: number, rot: number, scale: number, tint?: number) {
    const o: MapObject = { id: this.nextId++, asset, x, y, rot, scale, ...(tint !== undefined ? { tint } : {}), ...(this.level ? { level: this.level } : {}) };
    this.objects.push(o);
    this.showObject(o);
    return o;
  }

  private removeObjects(test: (o: MapObject) => boolean) {
    const keep: MapObject[] = [];
    for (const o of this.objects) {
      if (!test(o)) {
        keep.push(o);
        continue;
      }
      const s = this.shown.get(o.id);
      s?.sprite.destroy();
      s?.shadow?.destroy();
      this.shown.delete(o.id);
    }
    this.objects = keep;
  }

  private showObject(o: MapObject) {
    const s = this.spriteOf(o);
    if (!s) return;
    const sprite = new this.P.Sprite(s.tex);
    sprite.anchor.set(0.5);
    const L = this.levelAt(lvl(o));
    L.layers[s.def.kind].addChild(sprite);
    let shadow: PIXI.Sprite | null = null;
    if (s.shadow) {
      shadow = new this.P.Sprite(s.shadow);
      shadow.anchor.set(0.5);
      shadow.alpha = SHADOW[s.def.kind]!.alpha;
      L.layers.sombras.addChild(shadow);
    }
    this.shown.set(o.id, { sprite, shadow });
    this.placeShown(o);
  }

  /** Põe o desenho de um objeto onde ele está (posição, giro, tamanho e a sombra sempre para o mesmo lado). */
  private placeShown(o: MapObject) {
    const s = this.spriteOf(o);
    const v = this.shown.get(o.id);
    if (!s || !v) return;
    const k = (s.def.size * CELL * o.scale) / s.tex.width;
    v.sprite.position.set(o.x, o.y);
    v.sprite.rotation = o.rot;
    v.sprite.scale.set(k);
    // A cor de variação vezes a luz que chega no topo do objeto (detalhes rentes ao chão já recebem o mapa de luz).
    const base = o.tint ?? 0xffffff;
    // Peça que brilha (cristal, orbe, o vidro do lampião) aparece acesa, sem a escuridão.
    const def = assetById(o.asset);
    const glowing = !!def && !!pieceState(def, o.state).light?.glow && this.lights.some((l) => l.owned && l.attachedTo === o.id);
    if (s.def.kind !== "detalhe" && !glowing) {
      const [r, g, b] = this.lightAt(o.x, o.y, this.objectHeight(o), lvl(o));
      v.sprite.tint = (Math.round((base >> 16) * r) << 16) | (Math.round(((base >> 8) & 255) * g) << 8) | Math.round((base & 255) * b);
    } else v.sprite.tint = base;
    if (v.shadow) {
      // A sombra vai para o lado oposto ao sol, mais comprida quanto mais baixo ele está; some à noite.
      const off = SHADOW[s.def.kind]!.offset * s.def.size * CELL * o.scale * this.day.shadowLength;
      v.shadow.position.set(o.x - this.day.sun[0] * off, o.y - this.day.sun[1] * off);
      v.shadow.rotation = o.rot;
      v.shadow.scale.set(k);
      v.shadow.alpha = SHADOW[s.def.kind]!.alpha * this.day.shadowStrength;
    }
  }

  private refreshAll() {
    for (const v of this.shown.values()) {
      v.sprite.destroy();
      v.shadow?.destroy();
    }
    this.shown.clear();
    // Os maiores primeiro dentro de cada camada: copas grandes não somem embaixo das pequenas.
    for (const kind of KIND_ORDER) for (const o of this.objects.filter((x) => assetById(x.asset)?.kind === kind)) this.showObject(o);
    this.splatSource?.update();
    this.rebuildCoast();
    this.drawPaths();
    this.redrawHouses();
  }

  /**
   * Os caminhos com faixa: uma fita por caminho, a textura correndo ao longo do traço (repetindo na proporção dela).
   * A estrada fica rente ao chão (os objetos e as casas por cima); a cerca, junto dos objetos.
   */
  private drawPaths() {
    for (const m of this.pathMeshes.splice(0)) m.destroy();
    for (const p of this.paths) {
      const def = pathById(p.kind);
      const tex = this.pathTextures.get(p.kind);
      if (!def || !tex || p.points.length < 2) continue;
      const w = p.width * CELL;
      const { positions, uvs, indices } = ribbon(p.points, w / 2, (w * tex.width) / tex.height);
      const mesh = new this.P.Mesh({ geometry: new this.P.MeshGeometry({ positions, uvs, indices }), texture: tex });
      const L = this.levelAt(lvl(p));
      (def.layer === "objeto" ? L.layers.objeto : L.layers.detalhe).addChild(mesh);
      this.pathMeshes.push(mesh);
    }
    this.tintPaths();
  }
  /** A cerca (junto dos objetos, acima do mapa de luz) recebe a luz pela cor, como os objetos. */
  private tintPaths() {
    let i = 0;
    for (const p of this.paths) {
      const def = pathById(p.kind);
      if (!def || !this.pathTextures.has(p.kind) || p.points.length < 2) continue;
      const mesh = this.pathMeshes[i++];
      if (!mesh || def.layer !== "objeto") continue;
      const mid = p.points[Math.floor(p.points.length / 2)]!;
      const [r, g, b] = this.lightAt(mid[0], mid[1], def.height ?? 1, lvl(p));
      mesh.tint = (Math.round(r * 255) << 16) | (Math.round(g * 255) << 8) | Math.round(b * 255);
    }
  }
  /**
   * O traço solto vira caminho: suavizado; a faixa (estrada, cerca) entra como caminho, a pintura (rio, trilha) pinta o
   * terreno com a largura escolhida.
   */
  private finishPath(raw: Array<[number, number]>) {
    const def = pathById(this.pathKind);
    if (!def || raw.length < 2) return;
    const points = smooth(resample(raw, CELL * 0.5), 4);
    this.pushUndo();
    if (def.paint) {
      const r = (this.pathWidth * CELL) / 2;
      for (let i = 0; i < points.length - 1; i++) {
        const [a, b] = [points[i]!, points[i + 1]!];
        const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / (r * 0.25)));
        for (let k = 0; k < n; k++) this.dab(a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n, r, def.paint, 1);
      }
      this.rebuildCoast();
    } else {
      this.paths.push({ id: this.nextId++, kind: def.id, points, width: this.pathWidth, ...(this.level ? { level: this.level } : {}) });
      this.drawPaths();
    }
    this.changed();
  }
  /** O tipo e a largura (quadrados) do próximo caminho. */
  setPath(kind: string, width: number) {
    if (pathById(kind)) this.pathKind = kind;
    this.pathWidth = width;
  }

  /** O objeto sob o ponto (o de cima primeiro), pelo retângulo girado dele. Detalhes só se não houver outro. */
  private hit(wx: number, wy: number): MapObject | null {
    let found: MapObject | null = null;
    let foundRank = -1;
    for (const o of this.objects) {
      const s = this.spriteOf(o);
      if (!s || lvl(o) !== this.level) continue;
      const rank = KIND_ORDER.indexOf(s.def.kind);
      if (rank < foundRank) continue;
      const k = (s.def.size * CELL * o.scale) / s.tex.width;
      const c = Math.cos(-o.rot);
      const n = Math.sin(-o.rot);
      const dx = (wx - o.x) * c - (wy - o.y) * n;
      const dy = (wx - o.x) * n + (wy - o.y) * c;
      if (Math.abs(dx) < (s.tex.width * k) / 2.2 && Math.abs(dy) < (s.tex.height * k) / 2.2) {
        found = o;
        foundRank = rank;
      }
    }
    return found;
  }

  private select(id: number | null) {
    this.selected = id;
    this.emit();
  }

  /** Espalha detalhes ou árvores em volta de (wx, wy), sem amontoar. */
  private scatter(wx: number, wy: number) {
    const trees = this.tool === "arvores";
    const r = this.brushSize * CELL;
    const gap = trees ? CELL * 2 : CELL * 0.32;
    // Árvores: sorteia entre todas as do catálogo (carvalho, pinheiro, bétula…).
    const pool = trees ? ASSETS.filter((a) => a.kind === "arvore").map((a) => a.id) : DETAIL_SETS[this.detailSet]!.ids;
    const kind = trees ? "arvore" : "detalhe";
    const existing = this.objects.filter((o) => lvl(o) === this.level && assetById(o.asset)?.kind === kind);
    const max = trees ? 1 : Math.max(1, Math.round(this.strength * 4));
    for (const p of scatterInCircle({ x: wx, y: wy, r, gap, max, existing, rand: this.rand })) {
      if (p.x < 0 || p.y < 0 || p.x > this.cols * CELL || p.y > this.rows * CELL) continue;
      const scale = 1 + (this.rand() * 2 - 1) * this.sizeVar;
      this.addObject(pool[Math.floor(this.rand() * pool.length)]!, p.x, p.y, this.rand() * Math.PI * 2, scale, this.randomTint());
    }
  }

  // ───────────────────────────── Desfazer, guardar ─────────────────────────────

  private snapshot(): Snapshot {
    return { cols: this.cols, rows: this.rows, paths: this.paths.map((p) => ({ ...p, points: p.points.map((q) => [...q] as Pt) })), weights: this.weights.slice(), cliff: this.cliff.slice(), objects: this.objects.map((o) => ({ ...o })), lights: this.lights.map((l) => ({ ...l })), houses: this.houses.map(cloneHouse), grid: { ...this.gridCfg } };
  }
  private pushUndo() {
    if (this.mw) this.undoStack.push(this.snapshot());
    if (this.undoStack.length > MAX_UNDO) this.undoStack.shift();
    this.redoStack = [];
  }
  private restore(s: Snapshot) {
    if (s.cols !== this.cols || s.rows !== this.rows) {
      this.resize(s.cols, s.rows);
      this.fit();
    }
    this.weights.set(s.weights);
    this.cliff.set(s.cliff);
    this.objects = s.objects.map((o) => ({ ...o }));
    this.lights = s.lights.map((l) => ({ ...l }));
    this.houses = s.houses.map(cloneHouse);
    this.paths = s.paths.map((p) => ({ ...p, points: p.points.map((q) => [...q] as Pt) }));
    this.gridCfg = { ...s.grid };
    this.drawGrid();
    this.draft = [];
    this.selectedHouse = null;
    this.select(null);
    this.selectedLight = null;
    this.refreshAll();
    this.syncLights();
    this.changed();
  }

  /** Avisa a interface e guarda no navegador (um pouco depois, para não guardar a cada pincelada). */
  private changed() {
    // A luz presa a um objeto que saiu vai junto com ele.
    const orphans = this.lights.filter((l) => l.attachedTo !== undefined && !this.objects.some((o) => o.id === l.attachedTo));
    if (orphans.length) {
      this.lights = this.lights.filter((l) => !orphans.includes(l));
      this.syncLights();
    }
    this.occlusionDirty = true;
    this.emit();
    clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => this.save(), 800);
  }
  private emit() {
    this.onStatus({ canUndo: this.undoStack.length > 0, canRedo: this.redoStack.length > 0, selected: this.objects.find((o) => o.id === this.selected) ?? null, selectedLight: this.lights.find((l) => l.id === this.selectedLight) ?? null, lightValues: this.lightValues(), selectedHouse: this.houses.find((h) => h.id === this.selectedHouse) ?? null, cols: this.cols, rows: this.rows, level: this.level, levels: Math.max(this.levels.length, this.level + 1), exportRect: this.exportRect, grid: this.gridCfg, draft: this.draft.length });
  }
  /**
   * O mapa inteiro, para guardar e abrir de novo (no navegador, ou como arquivo da peça "mapa" do compêndio): o
   * terreno (pesos e penhasco, em base64), objetos, luzes, casas, caminhos, a hora e a área da imagem.
   */
  source(): MapSource {
    // v2: as construções com contorno (as antigas, de retângulo, abrem pelo normalizeHouse) e a grade.
    return { v: 2, cols: this.cols, rows: this.rows, weights: toBase64(this.weights), cliff: toBase64(this.cliff), objects: this.objects, lights: this.lights, houses: this.houses, paths: this.paths, hour: this.hour, exportRect: this.exportRect, grid: this.gridCfg };
  }
  private save() {
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify(this.source()));
    } catch {
      // Sem espaço ou sem armazenamento (aba anônima): o mapa vale só até fechar.
    }
  }
  private load() {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      return raw ? this.applySource(JSON.parse(raw) as MapSource) : false;
    } catch {
      return false;
    }
  }
  /**
   * O que vai para a Mesa ao usar o mapa como cena: o tamanho (o da área da imagem), as paredes e portas das
   * construções, os objetos altos (volume do chão a 1,8 m ou mais bloqueia a visão) e as luzes, contados do canto da
   * área e MEDIDOS NA GRADE do mapa (grade de 3 m: um quadrado da Mesa vale dois do editor). Só o térreo: a Mesa ainda
   * não tem andares. A Mesa só tem grade quadrada: com hexágonos, vai a quadrada do mesmo tamanho.
   */
  forMesa(): MesaScene {
    const r = this.exportRect ?? { x: 0, y: 0, w: this.cols, h: this.rows };
    const k = 1 / gridStep(this.gridCfg);
    const round = (v: number) => Math.round(v * 1000) / 1000;
    const local = (x: number, y: number): [number, number] => [round((x - r.x) * k), round((y - r.y) * k)];
    const inside = ([x, y]: [number, number]) => x >= -0.5 * k && y >= -0.5 * k && x <= (r.w + 0.5) * k && y <= (r.h + 0.5) * k;
    const walls: MesaScene["walls"] = [];
    for (const h of this.houses) {
      if (lvl(h)) continue;
      for (const w of wallsForMesa(h)) {
        const points = w.points.map(([x, y]) => local(x, y));
        if (points.some(inside)) walls.push(w.kind === "porta" ? { kind: "porta", points, aberta: !!w.aberta } : { kind: "parede", points });
      }
    }
    for (const o of this.objects) {
      const def = assetById(o.asset);
      const tex = this.spriteOf(o)?.tex;
      if (lvl(o) || !def || !tex) continue;
      const w = def.size * CELL * o.scale;
      const at = { x: o.x, y: o.y, rot: o.rot, w, h: (w * tex.height) / tex.width };
      for (const v of this.objectVolumes(o)) {
        if (v.bottom > 0.1 || v.top < 1.8) continue;
        const segs = volumeSegments(v, at);
        const points = [...segs.map((sg) => local(sg[0] / CELL, sg[1] / CELL)), local(segs[0]![0] / CELL, segs[0]![1] / CELL)];
        if (points.some(inside)) walls.push({ kind: "objeto", points });
      }
    }
    const lights: MesaScene["lights"] = [];
    for (const l of this.lights) {
      if (lvl(l) || !lightById(l.kind)) continue;
      const p = this.lightProps(l);
      const [x, y] = local(l.x / CELL, l.y / CELL);
      if (inside([x, y])) lights.push({ x, y, raio: round((p.radius / CELL) * k), cor: `#${p.color.toString(16).padStart(6, "0")}`, intensidade: round(p.intensity) });
    }
    return { cols: round(r.w * k), rows: round(r.h * k), walls, lights };
  }
  /** Abre um mapa guardado (de source()), guardando o atual para desfazer. */
  loadSource(s: MapSource) {
    this.pushUndo();
    if (!this.applySource(s)) throw new Error("Este arquivo de mapa não abriu (formato estranho).");
    this.changed();
  }
  private applySource(s: MapSource) {
    try {
      this.selected = null;
      this.selectedLight = null;
      this.selectedHouse = null;
      const weights = fromBase64(s.weights);
      if (weights.length !== s.cols * MASK * s.rows * MASK * 4) return false;
      this.resize(s.cols, s.rows);
      this.weights.set(weights);
      const cliff = s.cliff ? fromBase64(s.cliff) : null;
      if (cliff && cliff.length === this.cliff.length) this.cliff.set(cliff);
      this.objects = s.objects.filter((o) => assetById(o.asset));
      this.lights = (s.lights ?? []).filter((l) => lightById(l.kind));
      this.houses = (s.houses ?? []).map(normalizeHouse).filter((h): h is House => h !== null);
      this.gridCfg = normalizeGrid(s.grid);
      this.draft = [];
      this.exportRect = s.exportRect ?? null;
      this.paths = (s.paths ?? []).filter((p) => pathById(p.kind));
      this.nextId = Math.max(0, ...this.objects.map((o) => o.id), ...this.lights.map((l) => l.id), ...this.houses.map((h) => h.id), ...this.paths.map((p) => p.id)) + 1;
      this.redrawHouses();
      if (typeof s.hour === "number") this.setTime(s.hour);
      this.syncLights();
      this.refreshAll();
      this.fit();
      this.emit();
      return true;
    } catch {
      return false;
    }
  }

  // ───────────────────────────── Vista e entrada ─────────────────────────────

  private fit() {
    const W = this.cols * CELL;
    const H = this.rows * CELL;
    const sw = this.app.screen.width;
    const sh = this.app.screen.height;
    const k = Math.min(sw / W, sh / H) * 0.94;
    this.view.scale.set(k);
    this.view.position.set((sw - W * k) / 2, (sh - H * k) / 2);
  }

  private drawGrid() {
    const g = this.grid;
    g.clear();
    for (const [a, b] of gridLines(this.gridCfg, this.cols, this.rows)) g.moveTo(a[0] * CELL, a[1] * CELL).lineTo(b[0] * CELL, b[1] * CELL);
    g.stroke({ width: 3, color: 0x000000, alpha: 0.18 });
    this.gridMask.clear().rect(0, 0, this.cols * CELL, this.rows * CELL).fill(0xffffff);
    g.visible = this.showGrid;
  }

  /** Por cima de tudo: o círculo do pincel, a forma sendo desenhada e o objeto selecionado. */
  private drawOverlay() {
    const g = this.overlay;
    g.clear();
    const k = this.view.scale.x;
    // O overlay fica na vista, ao lado do conteúdo (mesma escala, mesmas coordenadas), mas fora da imagem exportada.
    const line = 2 / k;
    const sel = this.objects.find((o) => o.id === this.selected);
    if (sel) {
      const s = this.spriteOf(sel)!;
      const sc = (s.def.size * CELL * sel.scale) / s.tex.width;
      const hw = (s.tex.width * sc) / 2;
      const hh = (s.tex.height * sc) / 2;
      const c = Math.cos(sel.rot);
      const n = Math.sin(sel.rot);
      const pts = [
        [-hw, -hh],
        [hw, -hh],
        [hw, hh],
        [-hw, hh],
      ].flatMap(([x, y]) => [sel.x + x! * c - y! * n, sel.y + x! * n + y! * c]);
      g.poly(pts, true).stroke({ width: line * 1.5, color: 0xd4a24c, alpha: 1 });
    }
    // Construções: o formato sendo arrastado (já encaixado), os pontos da livre ou da muralha, a selecionada com os
    // pontos para arrastar e, com porta/janela, onde a abertura vai ficar.
    const px = (pts: Array<[number, number]>) => pts.flatMap(([x, y]) => [x * CELL, y * CELL]);
    if (this.stroke?.kind === "casa") {
      const o = this.boxOutline(this.stroke.start, this.stroke.last);
      if (o) g.poly(px(o), true).stroke({ width: line * 1.5, color: 0xffffff, alpha: 0.95 });
    }
    if (this.tool === "casa" && this.draft.length) {
      const next = this.pointer ? this.snapHere([this.pointer[0] / CELL, this.pointer[1] / CELL]) : null;
      const pts = next ? [...this.draft, next] : this.draft;
      g.poly(px(pts), false).stroke({ width: line * 1.5, color: 0xffffff, alpha: 0.95 });
      // O primeiro ponto maior: clicar nele fecha a construção livre.
      for (const [i, [x, y]] of this.draft.entries()) g.circle(x * CELL, y * CELL, (i === 0 ? 7 : 4) * line).fill({ color: i === 0 ? 0xd4a24c : 0xffffff });
    }
    // O traço do caminho enquanto é desenhado (a largura escolhida, translúcida).
    if (this.stroke?.kind === "caminho" && this.stroke.points.length > 1) {
      g.poly(this.stroke.points.flat(), false).stroke({ width: this.pathWidth * CELL, color: 0xd4a24c, alpha: 0.35, cap: "round", join: "round" });
    }
    // A área da imagem: o retângulo sendo escolhido, ou o escolhido (o resto do mapa escurece com a ferramenta Recorte).
    const er = this.stroke?.kind === "recorte" ? this.gridRect(this.stroke.start, this.stroke.last) : this.exportRect;
    if (er) {
      if (this.tool === "recorte") {
        g.rect(0, 0, this.cols * CELL, this.rows * CELL).fill({ color: 0x000000, alpha: 0.45 });
        g.rect(er.x * CELL, er.y * CELL, er.w * CELL, er.h * CELL).cut();
      }
      g.rect(er.x * CELL, er.y * CELL, er.w * CELL, er.h * CELL).stroke({ width: line * 2, color: 0xd4a24c, alpha: 0.95 });
    }
    const selH = this.houses.find((h) => h.id === this.selectedHouse);
    if (selH && this.tool === "casa") {
      g.poly(px(selH.outline), !selH.open).stroke({ width: line * 1.5, color: 0xd4a24c, alpha: 1 });
      if (this.houseMode === "desenhar")
        for (const hd of this.handles(selH)) {
          if (hd.insert === undefined) g.rect(hd.p[0] * CELL - 6 * line, hd.p[1] * CELL - 6 * line, 12 * line, 12 * line).fill({ color: 0xd4a24c }).stroke({ width: line, color: 0x24170e });
          else g.circle(hd.p[0] * CELL, hd.p[1] * CELL, 4 * line).fill({ color: 0xffffff, alpha: 0.85 }).stroke({ width: line, color: 0x24170e });
        }
    }
    if (this.tool === "casa" && this.houseMode !== "desenhar" && this.pointer) {
      const spot = this.openingHere(this.pointer);
      if (spot) {
        const p = openingPlace(spot.house, { at: spot.at, kind: this.houseMode, width: spot.width });
        const t = Math.max(0.35, houseDims(spot.house).wallThickness + 0.15) / 2;
        const corners = [
          [p.a[0] + p.inward[0] * t, p.a[1] + p.inward[1] * t],
          [p.b[0] + p.inward[0] * t, p.b[1] + p.inward[1] * t],
          [p.b[0] - p.inward[0] * t, p.b[1] - p.inward[1] * t],
          [p.a[0] - p.inward[0] * t, p.a[1] - p.inward[1] * t],
        ] as Array<[number, number]>;
        g.poly(px(corners), true).stroke({ width: line * 1.5, color: 0xd4a24c, alpha: 1 });
      }
    }
    // As luzes: um ponto da cor delas (some na imagem exportada); a selecionada mostra o alcance.
    // Só com a ferramenta Luzes: um anel em volta do fogo (para achar e arrastar), sem cobrir o desenho.
    for (const l of this.tool === "luz" ? this.lights : []) {
      const def = lightById(l.kind);
      if (!def) continue;
      g.circle(l.x, l.y, CELL * 0.4).stroke({ width: line * 1.5, color: l.id === this.selectedLight ? 0xd4a24c : 0xffffff, alpha: 0.85 });
      if (l.id === this.selectedLight) g.circle(l.x, l.y, this.lightProps(l).radius).stroke({ width: line, color: 0xd4a24c, alpha: 0.6 });
    }
    const st = this.stroke;
    if (st?.kind === "forma") {
      const [x0, y0] = st.start;
      const [x1, y1] = st.last;
      if (this.shape === "retangulo") g.rect(Math.min(x0, x1), Math.min(y0, y1), Math.abs(x1 - x0), Math.abs(y1 - y0));
      else if (this.shape === "elipse") g.ellipse((x0 + x1) / 2, (y0 + y1) / 2, Math.abs(x1 - x0) / 2, Math.abs(y1 - y0) / 2);
      else if (st.points.length > 1) g.poly(st.points.flat(), false);
      g.stroke({ width: line, color: 0xffffff, alpha: 0.9 });
    }
    const brushes: PaintTool[] = ["terreno", "detalhes", "arvores", "apagarObjetos"];
    if (this.pointer && brushes.includes(this.tool) && !this.pan) {
      g.circle(this.pointer[0], this.pointer[1], this.brushSize * CELL).stroke({ width: line, color: 0xffffff, alpha: 0.7 });
    }
  }

  private toWorld(e: PointerEvent | WheelEvent): [number, number] {
    const r = this.app.canvas.getBoundingClientRect();
    return [(e.clientX - r.left - this.view.x) / this.view.scale.x, (e.clientY - r.top - this.view.y) / this.view.scale.y];
  }

  private bindInput() {
    const el = this.app.canvas;
    el.style.touchAction = "none";
    const down = (e: PointerEvent) => {
      el.setPointerCapture(e.pointerId);
      const w = this.toWorld(e);
      // Botão do meio, o direito, o espaço apertado ou a ferramenta Mover: arrasta a vista.
      if (e.button === 1 || e.button === 2 || this.spaceDown || this.tool === "mover") {
        this.pan = { x: e.clientX, y: e.clientY, vx: this.view.x, vy: this.view.y, button: e.button };
        el.style.cursor = "grabbing";
        return;
      }
      if (e.button !== 0) return;
      const base = { last: w, start: w, points: [w] as Array<[number, number]> };
      switch (this.tool) {
        case "terreno":
          this.pushUndo();
          this.stroke = { kind: "pintar", ...base };
          this.dab(w[0], w[1], this.brushSize * CELL, this.brushTerrain, this.strength);
          break;
        case "forma":
          this.stroke = { kind: "forma", ...base };
          break;
        case "detalhes":
        case "arvores":
          this.pushUndo();
          this.stroke = { kind: "espalhar", ...base };
          this.scatter(w[0], w[1]);
          break;
        case "apagarObjetos":
          this.pushUndo();
          this.stroke = { kind: "apagar", ...base };
          this.eraseObjects(w);
          break;
        case "objeto": {
          this.pushUndo();
          // O objeto novo fica selecionado: R gira, + e − mudam o tamanho, sem trocar de ferramenta.
          // Peça feita para tingir (o cristal, o tapete) entra na cor dela.
          const o = this.addObject(this.placeAsset, w[0], w[1], 0, 1, assetById(this.placeAsset)?.tint);
          // Peça que já vem com luz (a fogueira acesa): a luz entra presa nela.
          this.ownLights(o);
          this.select(o.id);
          this.changed();
          break;
        }
        case "caminho":
          // Um traço livre: ao soltar, vira estrada, cerca, rio ou trilha.
          this.stroke = { kind: "caminho", ...base };
          break;
        case "recorte":
          // A área da imagem exportada: arrasta um retângulo (na grade).
          this.stroke = { kind: "recorte", ...base };
          break;
        case "casa": {
          const q: [number, number] = [w[0] / CELL, w[1] / CELL];
          if (this.houseMode !== "desenhar") {
            // Porta ou janela: na parede mais perto do clique (por dentro ou por fora), em qualquer construção.
            const spot = this.openingHere(w);
            if (!spot) break;
            this.pushUndo();
            const next = toggleOpening(spot.house, spot.at, this.houseMode, spot.width);
            this.houses = this.houses.map((x) => (x.id === next.id ? next : x));
            this.selectedHouse = next.id;
            this.redrawHouses();
            this.changed();
            break;
          }
          // Um ponto da selecionada: arrasta a quina (ou cria uma no meio do lado e arrasta).
          const sel = this.houses.find((x) => x.id === this.selectedHouse);
          const hd = sel ? this.handleAt(sel, w) : null;
          if (sel && hd) {
            this.pushUndo();
            if (hd.insert !== undefined) {
              // A quina nova fica no meio do lado: o formato (e o perímetro, e as portas) não mudam até arrastar.
              const outline = [...sel.outline];
              outline.splice(hd.insert, 0, [hd.p[0], hd.p[1]]);
              this.houses = this.houses.map((x) => (x.id === sel.id ? { ...x, outline } : x));
            }
            this.stroke = { kind: "vertice", ...base, vertex: hd.index };
            this.lastGrab = { house: sel.id, index: hd.index, at: performance.now() };
            break;
          }
          const here = this.houses.filter((x) => lvl(x) === this.level);
          const clicking = this.houseForm === "livre" || this.houseForm === "muralha";
          // Fora de um desenho por pontos, clicar numa construção seleciona (o telhado some para ver dentro) e arrastar
          // muda de lugar.
          const h = clicking && this.draft.length ? null : houseAt(here, q);
          if (h) {
            this.pushUndo();
            this.selectedHouse = h.id;
            this.redrawHouses();
            this.emit();
            this.stroke = { kind: "moverCasa", ...base, grab: [q[0] - h.outline[0]![0], q[1] - h.outline[0]![1]] };
            break;
          }
          if (this.selectedHouse !== null) {
            this.selectedHouse = null;
            this.redrawHouses();
            this.emit();
          }
          if (!clicking) {
            this.stroke = { kind: "casa", ...base };
            break;
          }
          // Livre ou muralha: cada clique é um ponto. Clicar no primeiro (livre) ou de novo no último (duplo clique)
          // termina.
          const p = this.snapHere(q);
          const near = (a: [number, number]) => Math.hypot(p[0] - a[0], p[1] - a[1]) * CELL * this.view.scale.x < 12;
          const first = this.draft[0];
          const last = this.draft[this.draft.length - 1];
          if ((this.houseForm === "livre" && first && this.draft.length >= 3 && near(first)) || (last && near(last))) {
            this.finishDraft();
            break;
          }
          if (this.draft.length < MAX_EDGES) this.draft.push(p);
          this.emit();
          break;
        }
        case "luz": {
          // Perto de uma luz: seleciona e arrasta. Longe: põe uma nova do tipo escolhido.
          this.pushUndo();
          let l = this.lightHit(w[0], w[1]);
          if (!l) {
            // Em cima de um objeto solto (a carroça, um poste): a luz fica presa nele, na altura dele (dá para soltar).
            const host = this.objectUnder(w[0], w[1]);
            const at = this.level ? { level: this.level } : {};
            l = host ? { id: this.nextId++, kind: this.lightKind, x: host.x, y: host.y, attachedTo: host.id, ...at } : { id: this.nextId++, kind: this.lightKind, x: w[0], y: w[1], ...at };
            this.lights.push(l);
            this.syncLights();
          }
          this.selectedLight = l.id;
          this.stroke = { kind: "arrastar", ...base, grab: [w[0] - l.x, w[1] - l.y] };
          this.emit();
          break;
        }
        case "selecionar": {
          const o = this.hit(w[0], w[1]);
          this.select(o?.id ?? null);
          if (o) {
            this.pushUndo();
            this.stroke = { kind: "arrastar", ...base, grab: [w[0] - o.x, w[1] - o.y] };
          }
          break;
        }
      }
    };
    const move = (e: PointerEvent) => {
      const w = this.toWorld(e);
      this.pointer = w;
      if (this.pan) {
        this.view.position.set(this.pan.vx + e.clientX - this.pan.x, this.pan.vy + e.clientY - this.pan.y);
        return;
      }
      let st = this.stroke;
      if (!st) return;
      // Pintando além da borda: o mapa cresce daquele lado (e o traço anda junto com as coordenadas).
      if (this.autoGrow && (st.kind === "pintar" || st.kind === "forma" || st.kind === "espalhar" || st.kind === "caminho")) {
        const W = this.cols * CELL;
        const H = this.rows * CELL;
        const g = [w[0] < 0 ? GROW : 0, w[1] < 0 ? GROW : 0, w[0] > W ? GROW : 0, w[1] > H ? GROW : 0] as const;
        if (g.some((v) => v) && this.expand(...g)) {
          const sx = g[0] * CELL;
          const sy = g[1] * CELL;
          const shift = (p: [number, number]): [number, number] => [p[0] + sx, p[1] + sy];
          st = this.stroke = { ...st, last: shift(st.last), start: shift(st.start), points: st.points.map(shift) };
          [w[0], w[1]] = this.toWorld(e);
        }
      }
      const [lx, ly] = st.last;
      const dist = Math.hypot(w[0] - lx, w[1] - ly);
      if (st.kind === "pintar") {
        // Pinceladas espaçadas por um quarto do raio: traço contínuo, sem pesar.
        const r = this.brushSize * CELL;
        const step = Math.max(WS, r * 0.25);
        const n = Math.ceil(dist / step);
        for (let i = 1; i <= n; i++) this.dab(lx + ((w[0] - lx) * i) / n, ly + ((w[1] - ly) * i) / n, r, this.brushTerrain, this.strength * 0.6);
        st.last = w;
      } else if (st.kind === "espalhar") {
        if (dist > this.brushSize * CELL * 0.5) {
          this.scatter(w[0], w[1]);
          st.last = w;
        }
      } else if (st.kind === "apagar") {
        this.eraseObjects(w);
        st.last = w;
      } else if (st.kind === "forma") {
        st.last = w;
        if (this.shape === "laco" && dist > WS * 2) st.points.push(w);
      } else if (st.kind === "casa" || st.kind === "recorte") {
        st.last = w;
      } else if (st.kind === "caminho") {
        if (dist > CELL * 0.2) {
          st.points.push(w);
          st.last = w;
        }
      } else if (st.kind === "moverCasa" && st.grab) {
        // O primeiro ponto do contorno vai para onde o ponteiro manda (encaixado); o resto anda junto, sem sair do mapa.
        const h = this.houses.find((x) => x.id === this.selectedHouse);
        if (h) {
          const target = this.snapHere([w[0] / CELL - st.grab[0], w[1] / CELL - st.grab[1]]);
          const b = bounds(h.outline);
          const dx = Math.max(-b.x0, Math.min(this.cols - b.x1, target[0] - h.outline[0]![0]));
          const dy = Math.max(-b.y0, Math.min(this.rows - b.y1, target[1] - h.outline[0]![1]));
          if (Math.abs(dx) > 1e-9 || Math.abs(dy) > 1e-9) {
            this.houses = this.houses.map((x) => (x.id === h.id ? { ...x, outline: translate(x.outline, dx, dy) } : x));
            this.redrawHouses();
          }
        }
        st.last = w;
      } else if (st.kind === "vertice" && st.vertex !== undefined) {
        const h = this.houses.find((x) => x.id === this.selectedHouse);
        const p = this.snapHere([Math.max(0, Math.min(this.cols, w[0] / CELL)), Math.max(0, Math.min(this.rows, w[1] / CELL))]);
        const old = h?.outline[st.vertex];
        if (h && old && (old[0] !== p[0] || old[1] !== p[1])) {
          const vertex = st.vertex;
          this.houses = this.houses.map((x) => (x.id === h.id ? { ...x, outline: x.outline.map((v, i) => (i === vertex ? p : v)) } : x));
          this.redrawHouses();
        }
        st.last = w;
      } else if (st.kind === "arrastar" && this.tool === "luz") {
        const l = this.lights.find((x) => x.id === this.selectedLight);
        if (l && st.grab) {
          const nx = w[0] - st.grab[0];
          const ny = w[1] - st.grab[1];
          // Arrastar uma luz presa para longe do objeto solta ela (fica com a altura que tinha).
          if (l.attachedTo !== undefined && Math.hypot(nx - l.x, ny - l.y) > CELL * 0.3) {
            l.height = this.lightProps(l).height;
            l.attachedTo = undefined;
            this.emit();
          }
          if (l.attachedTo === undefined) {
            l.x = nx;
            l.y = ny;
            this.syncLights();
          }
        }
        st.last = w;
      } else if (st.kind === "arrastar") {
        const o = this.objects.find((x) => x.id === this.selected);
        if (o && st.grab) {
          o.x = w[0] - st.grab[0];
          o.y = w[1] - st.grab[1];
          this.placeShown(o);
        }
        st.last = w;
      }
    };
    const up = (e: PointerEvent) => {
      if (this.pan) {
        // Clique direito sem arrastar, em cima de um objeto: abre o menu dele (estados, volumes, apagar).
        const still = Math.hypot(e.clientX - this.pan.x, e.clientY - this.pan.y) < 5;
        if (this.pan.button === 2 && still && e.type === "pointerup") {
          const o = this.hit(...this.toWorld(e));
          if (o && assetById(o.asset)?.kind !== "detalhe") {
            this.select(o.id);
            this.onObjectMenu?.({ x: e.clientX, y: e.clientY, id: o.id });
          }
        }
        this.pan = null;
        this.app.canvas.style.cursor = this.tool === "mover" ? "grab" : this.tool === "selecionar" ? "default" : "crosshair";
        return;
      }
      const st = this.stroke;
      this.stroke = null;
      if (!st) return;
      if (st.kind === "forma") {
        const [x0, y0] = st.start;
        const [x1, y1] = st.last;
        const tiny = this.shape === "laco" ? st.points.length < 3 : Math.abs(x1 - x0) < WS * 2 || Math.abs(y1 - y0) < WS * 2;
        if (tiny) return;
        this.pushUndo();
        if (this.shape === "retangulo") this.fillShape((ctx) => ctx.rect(Math.min(x0, x1), Math.min(y0, y1), Math.abs(x1 - x0), Math.abs(y1 - y0)));
        else if (this.shape === "elipse") this.fillShape((ctx) => ctx.ellipse((x0 + x1) / 2, (y0 + y1) / 2, Math.abs(x1 - x0) / 2, Math.abs(y1 - y0) / 2, 0, 0, Math.PI * 2));
        else
          this.fillShape((ctx) => {
            ctx.moveTo(st.points[0]![0], st.points[0]![1]);
            for (const [x, y] of st.points.slice(1)) ctx.lineTo(x, y);
            ctx.closePath();
          });
      }
      if (st.kind === "caminho") {
        this.finishPath(st.points);
        return;
      }
      if (st.kind === "recorte") {
        const r = this.gridRect(st.start, st.last);
        if (r.w >= 1 && r.h >= 1) {
          this.exportRect = r;
          this.changed();
        }
        return;
      }
      if (st.kind === "casa") {
        const o = this.boxOutline(st.start, st.last);
        if (o) this.addHouse(o, false);
        return;
      }
      if (st.kind === "vertice") {
        // Soltou a quina: tira as que ficaram em cima de outra ou no meio de uma reta (e põe no sentido certo).
        this.houses = this.houses.map((x) => (x.id === this.selectedHouse ? { ...x, outline: cleanOutline(x.outline, !x.open) } : x));
        this.redrawHouses();
      }
      if (st.kind === "pintar" || st.kind === "forma") this.rebuildCoast();
      this.changed();
    };
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      const sx = e.clientX - r.left;
      const sy = e.clientY - r.top;
      const old = this.view.scale.x;
      const W = this.cols * CELL;
      const min = Math.min(this.app.screen.width / W, this.app.screen.height / (this.rows * CELL)) * 0.5;
      // No máximo 1: um pixel da arte por pixel da tela (mais perto só borra).
      const k = Math.min(1, Math.max(min, old * Math.exp(-e.deltaY * 0.0015)));
      this.view.position.set(sx - ((sx - this.view.x) * k) / old, sy - ((sy - this.view.y) * k) / old);
      this.view.scale.set(k);
    };
    const leave = () => (this.pointer = null);
    const key = (e: KeyboardEvent, isDown: boolean) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable)) return;
      if (e.code === "Space") {
        this.spaceDown = isDown;
        if (isDown) e.preventDefault();
        return;
      }
      if (!isDown) return;
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) this.redo();
        else this.undo();
      } else if (mod && e.key.toLowerCase() === "y") {
        e.preventDefault();
        this.redo();
      } else if (this.draft.length && (e.key === "Enter" || e.key === "Escape" || e.key === "Backspace")) {
        // A construção por pontos: Enter termina, Esc desiste, Backspace tira o último ponto.
        e.preventDefault();
        if (e.key === "Enter") this.finishDraft();
        else if (e.key === "Escape") this.cancelDraft();
        else {
          this.draft.pop();
          this.emit();
        }
      } else if (this.selectedHouse !== null && (e.key === "Delete" || e.key === "Backspace")) {
        this.deleteSelectedHouse();
      } else if (this.selectedHouse !== null && e.key.toLowerCase() === "r") {
        this.rotateSelectedHouse(e.shiftKey ? -15 : 15);
      } else if (this.selectedLight !== null && (e.key === "Delete" || e.key === "Backspace")) {
        this.deleteSelectedLight();
      } else if (this.selected !== null) {
        if (e.key === "Delete" || e.key === "Backspace") this.deleteSelected();
        else if (e.key.toLowerCase() === "r") this.rotateSelected(e.shiftKey ? -15 : 15);
        else if (e.key === "+" || e.key === "=") this.scaleSelected(1.1);
        else if (e.key === "-") this.scaleSelected(1 / 1.1);
        else if (e.key === "Escape") this.select(null);
      }
    };
    const kd = (e: KeyboardEvent) => key(e, true);
    const ku = (e: KeyboardEvent) => key(e, false);
    const menu = (e: Event) => e.preventDefault();
    // Duplo clique numa quina da construção selecionada: tira a quina (sobra no mínimo um triângulo, ou uma reta na
    // muralha).
    const dbl = (e: MouseEvent) => {
      if (this.tool !== "casa" || this.houseMode !== "desenhar") return;
      const h = this.houses.find((x) => x.id === this.selectedHouse);
      const r = el.getBoundingClientRect();
      const w: [number, number] = [(e.clientX - r.left - this.view.x) / this.view.scale.x, (e.clientY - r.top - this.view.y) / this.view.scale.y];
      const hd = h ? this.handleAt(h, w) : null;
      if (!h || !hd || hd.insert !== undefined || h.outline.length <= (h.open ? 2 : 3)) return;
      const g = this.lastGrab;
      if (!g || g.house !== h.id || g.index !== hd.index || performance.now() - g.at > 800) return;
      // O arrasto do clique já guardou para desfazer.
      this.houses = this.houses.map((x) => (x.id === h.id ? { ...x, outline: cleanOutline(x.outline.filter((_, i) => i !== hd.index), !x.open) } : x));
      this.redrawHouses();
      this.changed();
    };
    el.addEventListener("dblclick", dbl);
    el.addEventListener("pointerdown", down);
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
    el.addEventListener("pointerleave", leave);
    el.addEventListener("wheel", wheel, { passive: false });
    el.addEventListener("contextmenu", menu);
    window.addEventListener("keydown", kd);
    window.addEventListener("keyup", ku);
    this.cleanup.push(() => {
      el.removeEventListener("pointerdown", down);
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", up);
      el.removeEventListener("pointerleave", leave);
      el.removeEventListener("wheel", wheel);
      el.removeEventListener("contextmenu", menu);
      el.removeEventListener("dblclick", dbl);
      window.removeEventListener("keydown", kd);
      window.removeEventListener("keyup", ku);
    });
  }

  private eraseObjects(w: [number, number]) {
    const r = this.brushSize * CELL;
    this.removeObjects((o) => lvl(o) === this.level && Math.hypot(o.x - w[0], o.y - w[1]) < r);
    const paths = this.paths.length;
    this.paths = this.paths.filter((p) => lvl(p) !== this.level || distanceToPath(p.points, w[0], w[1]) >= r);
    if (this.paths.length !== paths) this.drawPaths();
    const before = this.lights.length;
    this.lights = this.lights.filter((l) => lvl(l) !== this.level || Math.hypot(l.x - w[0], l.y - w[1]) >= r);
    if (this.lights.length !== before) this.syncLights();
  }
}

/** Liga ou desliga as ameias no alto da parede (o campo só existe quando ligado). */
function withBattlements(h: House, on: boolean): House {
  const { battlements: _, ...rest } = h;
  return on ? { ...rest, battlements: true } : rest;
}

/** O meio de uma linha aberta (a muralha gira em volta dele). */
function midpoint(pts: Array<[number, number]>): [number, number] {
  const b = bounds(pts);
  return [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2];
}
