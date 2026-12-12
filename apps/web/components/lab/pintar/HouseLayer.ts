// O desenho das construções no editor de mapas (a geometria está em lib/map/paint/houses.ts e outline.ts).
//
// Cada construção vira quatro coisas, em camadas diferentes do mapa:
// - o piso (a textura repetida dentro do contorno), embaixo de tudo;
// - as paredes, ao longo do contorno: parede fina é a faixa do topo de parede; parede grossa (muralha) é o adarve
//   (o piso por onde se anda lá em cima) com a faixa da parede nas duas beiradas. Portas e janelas nos lugares
//   delas; ameias, se tiver;
// - a sombra no chão, para o lado oposto ao sol: todas as construções do andar numa textura só (sombras que se
//   cruzam não escurecem em dobro);
// - o telhado, na camada de cima: águas iguais de qualquer formato (roofShader.ts), laje ou ameias. A luz é do
//   editor, não pintada. Some quando o mestre quer ver dentro.

import type * as PIXI from "pixi.js";
import { CELL, DOOR_URL, DOUBLE_DOOR_SPAN, DOUBLE_DOOR_URL, FLOORS, ROOFS, WALLS, WINDOW_URL } from "@/lib/map/paint/catalog";
import type { DayLight } from "@/lib/map/paint/daylight";
import { hasRoof, houseDims, openingPlace, roofGables, wallChains, type House, type Opening } from "@/lib/map/paint/houses";
import { MAX_EDGES, bounds, offsetLine, offsetOutline, roofEdges, type Pt } from "@/lib/map/paint/outline";
import { cleanAlpha, makeTileable, makeTileableX, neutralize, trimRows, type Pixels } from "@/lib/map/paint/pixels";
import { loadPixels, toCanvas } from "./images";
import { ROOF_FRAGMENT, ROOF_VERTEX } from "./roofShader";

/** O quanto a sombra se afasta, por metro de altura e por unidade de "comprimento de sombra" do sol. */
const SHADOW_PER_M = CELL * 0.18;
/** Pixels por quadrado na textura das sombras (baixa: a sombra sai de borda suave, e é barata). */
const SHADOW_RES = 8;
/** A partir desta espessura (em quadrados) a parede vira muralha: adarve no meio, a faixa da parede nas beiradas. */
const THICK = 0.45;
/** A largura da faixa da parede em cada beirada da parede grossa (quadrados). */
const FACE = 0.2;
/** As ameias, em quadrados: o comprimento de cada merlão, o vão entre eles e a profundidade. */
const MERLON = { len: 0.6, gap: 0.4, depth: 0.3 };
/** Quinas que viram mais que isso (radianos) ganham poste; as mais suaves (parede curva) só emendam. */
const POST_TURN = 0.45;
/** Pixels por repetição da textura do telhado (o mesmo tamanho de antes: 80% da textura). */
const ROOF_TILE = 0.8;

interface Textures {
  floors: Record<string, PIXI.Texture>;
  roofs: Record<string, PIXI.Texture>;
  walls: Record<string, PIXI.Texture>;
  /** As mesmas texturas em tons de cinza claros: com uma cor escolhida, o editor pinta por cima (madeira azul…). */
  neutral: { floors: Record<string, PIXI.Texture>; roofs: Record<string, PIXI.Texture>; walls: Record<string, PIXI.Texture> };
  door: PIXI.Texture;
  doubleDoor: PIXI.Texture;
  window: PIXI.Texture;
}

export interface HouseDrawOptions {
  /** A construção cujo telhado some (a que o mestre está editando); `showRoofs` falso esconde todos. */
  hideRoof: number | null;
  showRoofs: boolean;
  day: DayLight;
  /** As que têm outra em cima: o telhado vira laje (o chão do andar de cima). */
  covered?: Set<number>;
  /** As que são iluminadas pelo andar de cima (a laje é o chão de lá): luz branca, o mapa de luz de lá cuida. */
  litAbove?: Set<number>;
  /** A luz que chega no alto num ponto (ambiente e lampiões altos). */
  highLight: (x: number, y: number, height: number) => [number, number, number];
  /** Para desenhar a textura das sombras. */
  renderer: PIXI.Renderer;
  /** O tamanho do mapa, em quadrados. */
  cols: number;
  rows: number;
}

export class HouseLayer {
  readonly floors: PIXI.Container;
  readonly walls: PIXI.Container;
  readonly shadows: PIXI.Container;
  readonly roofs: PIXI.Container;
  private readonly P: typeof PIXI;
  private readonly tex: Textures;
  /**
   * O shader e a geometria de cada malha (piso e telhado): o Pixi apaga a malha junto com a camada, mas não o que
   * ela usa. Apagados aqui, a cada desenho.
   */
  private gpu: Array<{ geometry: PIXI.Geometry; shader: PIXI.Shader }> = [];
  private shadowRT: PIXI.RenderTexture | null = null;
  private readonly shadowSprite: PIXI.Sprite;

  /** Carrega os materiais (texturas emendáveis, peças sem poeira) antes de criar a camada. */
  static async load(P: typeof PIXI): Promise<HouseLayer> {
    const repeat = (c: HTMLCanvasElement) => new P.Texture({ source: new P.CanvasSource({ resource: c, addressMode: "repeat", autoGenerateMipmaps: true }) });
    // Cada material sai em duas versões: a natural e a neutra (cinza clara, para receber uma cor).
    const both = (p: Pixels) => [repeat(toCanvas(p)), repeat(toCanvas(neutralize(p)))] as const;
    const tile = async (url: string) => both(makeTileable(await loadPixels(url)));
    const piece = async (url: string) => {
      const p = await loadPixels(url);
      return new P.Texture({ source: new P.CanvasSource({ resource: toCanvas(cleanAlpha(p, 12)), autoGenerateMipmaps: true }) });
    };
    const [floors, roofs, wall, door, doubleDoor, win] = await Promise.all([
      Promise.all(FLOORS.map(async (f) => [f.id, await tile(f.url)] as const)),
      Promise.all(ROOFS.map(async (r) => [r.id, await tile(r.url)] as const)),
      Promise.all(WALLS.map(async (w) => [w.id, both(makeTileableX(trimRows(await loadPixels(w.url))))] as const)),
      piece(DOOR_URL),
      piece(DOUBLE_DOOR_URL),
      piece(WINDOW_URL),
    ]);
    return new HouseLayer(P, {
      floors: Object.fromEntries(floors.map(([id, t]) => [id, t[0]])),
      roofs: Object.fromEntries(roofs.map(([id, t]) => [id, t[0]])),
      walls: Object.fromEntries(wall.map(([id, t]) => [id, t[0]])),
      neutral: {
        floors: Object.fromEntries(floors.map(([id, t]) => [id, t[1]])),
        roofs: Object.fromEntries(roofs.map(([id, t]) => [id, t[1]])),
        walls: Object.fromEntries(wall.map(([id, t]) => [id, t[1]])),
      },
      door,
      doubleDoor,
      window: win,
    });
  }

  /**
   * Outra camada com as mesmas texturas (uma por andar). Só a primeira (a de load) apaga as texturas no destroy; as
   * outras apagam só os próprios desenhos.
   */
  spawn(): HouseLayer {
    return new HouseLayer(this.P, this.tex, false);
  }

  private constructor(
    P: typeof PIXI,
    tex: Textures,
    private readonly ownsTextures = true,
  ) {
    this.P = P;
    this.tex = tex;
    this.floors = new P.Container();
    this.walls = new P.Container();
    this.shadows = new P.Container();
    this.roofs = new P.Container();
    this.shadowSprite = new P.Sprite();
    this.shadows.addChild(this.shadowSprite);
  }

  /** Redesenha todas as construções do andar. */
  draw(houses: House[], opts: HouseDrawOptions) {
    for (const c of [this.floors, this.walls, this.roofs]) c.removeChildren().forEach((d) => d.destroy({ children: true }));
    this.freeGpu();
    for (const h of houses) {
      this.drawFloor(h);
      this.drawWalls(h);
      if (!opts.showRoofs || opts.hideRoof === h.id || !hasRoof(h)) continue;
      // Com outra em cima: o telhado vira laje, que é o chão de quem está em cima.
      const shown: House = opts.covered?.has(h.id) ? { ...h, roofShape: "laje" } : h;
      this.drawRoof(shown, opts.day, opts.litAbove?.has(h.id) ? () => [1, 1, 1] : opts.highLight);
    }
    this.drawShadows(houses, opts);
  }

  destroy() {
    for (const c of [this.floors, this.walls, this.shadows, this.roofs]) c.destroy({ children: true });
    this.freeGpu();
    this.shadowRT?.destroy(true);
    if (!this.ownsTextures) return;
    const n = this.tex.neutral;
    for (const t of [...Object.values(this.tex.floors), ...Object.values(this.tex.roofs), ...Object.values(this.tex.walls), this.tex.door, this.tex.doubleDoor, this.tex.window, ...Object.values(n.floors), ...Object.values(n.roofs), ...Object.values(n.walls)]) t.destroy(true);
  }

  private freeGpu() {
    for (const { geometry, shader } of this.gpu) {
      shader.destroy();
      geometry.destroy(true);
    }
    this.gpu = [];
  }

  /** A textura de um material e a cor que vai por cima: a natural (sem cor) ou a neutra pintada na cor escolhida. */
  private material(kind: "floors" | "roofs" | "walls", id: string, color: number | undefined) {
    const set = color === undefined ? this.tex[kind] : this.tex.neutral[kind];
    return { texture: set[id] ?? Object.values(set)[0]!, tint: color ?? 0xffffff };
  }

  // ───────────── Piso ─────────────

  private drawFloor(h: House) {
    if (h.open || !h.floor) return;
    const m = this.material("floors", h.floor, h.colors?.floor);
    this.floors.addChild(this.polyMesh(h.outline, m.texture, { mode: 0, tint: m.tint, tile: m.texture.width }));
  }

  // ───────────── Paredes ─────────────

  private drawWalls(h: House) {
    const d = houseDims(h);
    const t = d.wallThickness;
    const color = h.colors?.wall;
    const wallId = h.wall ?? WALLS[0]!.id;
    const strip = this.material("walls", wallId, color).texture;
    const parts: PIXI.Container[] = [];
    // Sem telhado: as ameias ficam no alto da parede (na muralha, dos dois lados; no pátio, do lado de fora).
    const merlons = h.battlements && d.roofShape === "nenhum";
    for (const chain of wallChains(h)) {
      if (t >= THICK) parts.push(...this.thickWall(chain.points, chain.loop, t, wallId, color));
      else parts.push(...this.thinWall(chain.points, chain.loop, t, strip, color));
      if (merlons) {
        const off = Math.max(0, t / 2 - Math.min(MERLON.depth, t) / 2);
        const sides = h.open ? [off, -off] : [-off];
        for (const s of sides) parts.push(this.merlons(offsetLine(chain.points, chain.loop, s), chain.loop, Math.min(MERLON.depth, t), wallId, color));
      }
    }
    for (const o of h.openings) parts.push(...this.opening(h, o));
    this.walls.addChild(...parts);
  }

  /** A parede fina: a faixa do topo de parede ao longo de cada lado, emendada nas quinas, com poste nas quinas vivas. */
  private thinWall(points: Pt[], loop: boolean, t: number, strip: PIXI.Texture, color: number | undefined, withPosts = true): PIXI.Container[] {
    const P = this.P;
    const W = t * CELL;
    const out: PIXI.Container[] = [];
    const n = points.length;
    const segs = loop ? n : n - 1;
    let run = 0;
    for (let i = 0; i < segs; i++) {
      const a = points[i]!;
      const b = points[(i + 1) % n]!;
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (len < 1e-6) continue;
      // Nas quinas a faixa passa um pouco da ponta (a metade da espessura, menos nas curvas suaves) para não abrir fresta.
      const extA = loop || i > 0 ? (W / 2) * Math.min(1, Math.tan(turnAt(points, loop, i) / 2) + 0.05) : 0;
      const extB = loop || i < segs - 1 ? (W / 2) * Math.min(1, Math.tan(turnAt(points, loop, (i + 1) % n) / 2) + 0.05) : 0;
      const s = new P.TilingSprite({ texture: strip, width: len * CELL + extA + extB, height: W });
      s.tileScale.set(W / strip.height);
      // A textura continua de um lado para o outro (sem recomeçar em cada quina).
      s.tilePosition.x = -(run * CELL - extA);
      s.tint = color ?? 0xffffff;
      s.anchor.set(0, 0.5);
      const ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
      s.rotation = ang;
      s.position.set(a[0] * CELL - Math.cos(ang) * extA, a[1] * CELL - Math.sin(ang) * extA);
      out.push(s);
      run += len;
    }
    // Postes nas quinas vivas: a parede não termina num corte seco.
    const corners = points.filter((_, i) => (loop || (i > 0 && i < n - 1)) && turnAt(points, loop, i) >= POST_TURN);
    if (withPosts && corners.length) {
      const r = W * 0.75;
      const posts = new P.Graphics();
      for (const p of corners) posts.roundRect(p[0] * CELL - r, p[1] * CELL - r, r * 2, r * 2, r * 0.3);
      posts.fill({ color: color ?? 0x5b412b }).stroke({ width: 4, color: 0x24170e, alpha: 0.9 });
      out.push(posts);
    }
    return out;
  }

  /**
   * A parede grossa (muralha, torre de castelo): o adarve (o piso de cima da parede, no material de `top` da
   * parede) emendado em ponta nas quinas, e a faixa da parede nas duas beiradas.
   */
  private thickWall(points: Pt[], loop: boolean, t: number, wallId: string, color: number | undefined): PIXI.Container[] {
    const P = this.P;
    const def = WALLS.find((w) => w.id === wallId) ?? WALLS[0]!;
    const top = this.material("floors", def.top ?? "pedra", color);
    const strip = this.material("walls", wallId, color).texture;
    const left = offsetLine(points, loop, t / 2);
    const right = offsetLine(points, loop, -t / 2);
    const n = points.length;
    const segs = loop ? n : n - 1;
    const walk = new P.Graphics();
    for (let i = 0; i < segs; i++) {
      const j = (i + 1) % n;
      const quad = [left[i]!, left[j]!, right[j]!, right[i]!].flatMap((p) => [p[0] * CELL, p[1] * CELL]);
      walk.poly(quad, true).fill({ texture: top.texture, color: top.tint, textureSpace: "global" });
    }
    // O contorno escuro das duas beiradas (e das pontas, se não for volta inteira).
    const edge = (pts: Pt[]) => walk.poly(pts.flatMap((p) => [p[0] * CELL, p[1] * CELL]), loop);
    edge(left).stroke({ width: 4, color: 0x24170e, alpha: 0.8 });
    edge(right).stroke({ width: 4, color: 0x24170e, alpha: 0.8 });
    if (!loop) {
      for (const k of [0, n - 1]) walk.moveTo(left[k]![0] * CELL, left[k]![1] * CELL).lineTo(right[k]![0] * CELL, right[k]![1] * CELL);
      walk.stroke({ width: 4, color: 0x24170e, alpha: 0.8 });
    }
    const out: PIXI.Container[] = [walk];
    // As faixas da parede nas beiradas (a borda de pedra do adarve).
    for (const side of [t / 2 - FACE / 2, -(t / 2 - FACE / 2)]) out.push(...this.thinWall(offsetLine(points, loop, side), loop, FACE, strip, color, false));
    return out;
  }

  /** As ameias ao longo de uma linha: merlões (blocos) com vãos entre eles, centrados em cada lado. */
  private merlons(line: Pt[], loop: boolean, depth: number, wallId: string, color: number | undefined): PIXI.Graphics {
    const def = WALLS.find((w) => w.id === wallId) ?? WALLS[0]!;
    const top = this.material("floors", def.top ?? "pedra", color);
    const g = new this.P.Graphics();
    const n = line.length;
    const segs = loop ? n : n - 1;
    const step = MERLON.len + MERLON.gap;
    for (let i = 0; i < segs; i++) {
      const a = line[i]!;
      const b = line[(i + 1) % n]!;
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (len < MERLON.len * 0.6) continue;
      const count = Math.max(1, Math.floor((len + MERLON.gap) / step));
      const used = count * step - MERLON.gap;
      const dir: Pt = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
      const nrm: Pt = [-dir[1], dir[0]];
      for (let k = 0; k < count; k++) {
        const s0 = (len - used) / 2 + k * step;
        const s1 = s0 + Math.min(MERLON.len, len);
        const pts = [
          [s0, -depth / 2],
          [s1, -depth / 2],
          [s1, depth / 2],
          [s0, depth / 2],
        ].flatMap(([u, v]) => [(a[0] + dir[0] * u! + nrm[0] * v!) * CELL, (a[1] + dir[1] * u! + nrm[1] * v!) * CELL]);
        g.poly(pts, true).fill({ texture: top.texture, color: shade(top.tint, 1.12), textureSpace: "global" }).stroke({ width: 4, color: 0x24170e, alpha: 0.85 });
      }
    }
    return g;
  }

  /** Porta ou janela na abertura. Porta de 2 ou mais: a porta dupla. Porta aberta: as folhas giram para dentro. */
  private opening(h: House, o: Opening): PIXI.Container[] {
    const P = this.P;
    const p = openingPlace(h, o);
    const ang = Math.atan2(p.dir[1], p.dir[0]);
    const at = (q: Pt): [number, number] => [q[0] * CELL, q[1] * CELL];
    if (o.kind === "janela") {
      const sp = new P.Sprite(this.tex.window);
      sp.anchor.set(0.5);
      sp.scale.set((p.width * CELL) / sp.texture.width, CELL / sp.texture.width);
      sp.position.set(...at(p.center));
      sp.rotation = ang;
      return [sp];
    }
    const double = p.width >= 1.5;
    const tex = double ? this.tex.doubleDoor : this.tex.door;
    // A imagem vai de poste a poste na largura da abertura.
    const span = double ? DOUBLE_DOOR_SPAN : 1;
    const k = (p.width * CELL) / (tex.width * span);
    if (!o.aberta) {
      const sp = new P.Sprite(tex);
      sp.anchor.set(0.5);
      sp.scale.set(k, double ? k : CELL / tex.width);
      sp.position.set(...at(p.center));
      sp.rotation = ang;
      return [sp];
    }
    // Aberta: cada folha gira 90° para dentro, presa no poste da ponta dela.
    const leaves: Array<{ hinge: Pt; dir: Pt; frame: [number, number] }> = double
      ? [
          { hinge: p.a, dir: p.dir, frame: [0, 0.5] },
          { hinge: p.b, dir: [-p.dir[0], -p.dir[1]], frame: [0.5, 1] },
        ]
      : [{ hinge: p.a, dir: p.dir, frame: [0, 1] }];
    return leaves.map((leaf) => {
      const frame = new P.Rectangle(tex.width * leaf.frame[0], 0, tex.width * (leaf.frame[1] - leaf.frame[0]), tex.height);
      const part = new P.Texture({ source: tex.source, frame });
      const sp = new P.Sprite(part);
      sp.anchor.set(0.5);
      sp.scale.set(k, double ? k : CELL / tex.width);
      const leafLen = (frame.width * k) / CELL;
      // A folha da esquerda tem o poste na ponta esquerda da imagem e gira +90°; a da direita, -90°: as duas com o
      // poste na parede e a ponta solta para dentro.
      const turn = leaf.dir === p.dir ? 1 : -1;
      const mid: Pt = [leaf.hinge[0] + leaf.dir[0] * 0.08 + p.inward[0] * (leafLen / 2 - 0.05), leaf.hinge[1] + leaf.dir[1] * 0.08 + p.inward[1] * (leafLen / 2 - 0.05)];
      sp.position.set(...at(mid));
      sp.rotation = ang + (Math.PI / 2) * turn;
      // A textura do recorte é destruída com o sprite (não a imagem inteira, que é compartilhada).
      sp.on("destroyed", () => part.destroy(false));
      return sp;
    });
  }

  // ───────────── Telhado ─────────────

  private drawRoof(h: House, day: DayLight, highLight: (x: number, y: number, height: number) => [number, number, number]) {
    const P = this.P;
    const d = houseDims(h);
    const eave = offsetOutline(h.outline, d.eave);
    const b = bounds(eave);
    const mat = this.material("roofs", h.roof, h.colors?.roof);
    const [mr, mg, mb] = [(mat.tint >> 16) / 255, ((mat.tint >> 8) & 255) / 255, (mat.tint & 255) / 255];
    // Só as luzes acima da cumeeira iluminam o telhado.
    const [ar, ag, ab] = highLight(((b.x0 + b.x1) / 2) * CELL, ((b.y0 + b.y1) / 2) * CELL, d.ridge);
    const flat = d.roofShape === "laje" || d.roofShape === "ameias";
    // A luz das águas: o quanto cada uma está virada para o sol (com o sol baixo, a diferença é maior).
    const sun = normalize3([day.sun[0], day.sun[1], Math.max(day.elevation, 0.2) * 1.4]);
    const roof = new P.Container();
    roof.addChild(
      this.polyMesh(eave, mat.texture, {
        mode: flat ? 2 : 1,
        tint: rgb(ar * mr, ag * mg, ab * mb),
        tile: mat.texture.width * ROOF_TILE,
        sun,
        pitch: flat ? 0 : (d.roofPitch * Math.PI) / 180,
        shade: day.shadowStrength,
        gables: roofGables(h),
      }),
    );
    const wallId = h.wall ?? WALLS[0]!.id;
    if (d.roofShape === "laje") {
      // A mureta em volta (na cor das paredes), para não parecer um piso solto no alto.
      const m = Math.max(0.1, d.wallThickness) * 0.8;
      const px = (pts: Pt[]) => pts.flatMap((p) => [p[0] * CELL, p[1] * CELL]);
      const wall = new P.Graphics()
        .poly(px(offsetOutline(eave, -m / 2)), true)
        .stroke({ width: m * CELL, color: h.colors?.wall ?? 0x8a7a66 })
        .poly(px(offsetOutline(eave, -m)), true)
        .stroke({ width: 3, color: 0x2a2018, alpha: 0.6 });
      wall.tint = rgb(ar, ag, ab);
      roof.addChild(wall);
    } else if (d.roofShape === "ameias") {
      const depth = Math.min(MERLON.depth, Math.max(0.15, d.wallThickness));
      const g = this.merlons(offsetOutline(eave, -depth / 2), true, depth, wallId, h.colors?.wall);
      g.tint = rgb(ar, ag, ab);
      roof.addChild(g);
    }
    this.roofs.addChild(roof);
  }

  /**
   * Um polígono desenhado pelo shader das construções (piso, telhado de águas, telhado plano). `pts` em quadrados.
   * A malha é só o retângulo em volta; o shader recorta o formato (com a borda suave).
   */
  private polyMesh(pts: Pt[], texture: PIXI.Texture, o: { mode: 0 | 1 | 2; tint: number; tile: number; sun?: [number, number, number]; pitch?: number; shade?: number; gables?: Set<number> }) {
    const P = this.P;
    const shape = pts.length > MAX_EDGES ? pts.filter((_, i) => i % Math.ceil(pts.length / MAX_EDGES) === 0) : pts;
    const edges = roofEdges(shape, o.gables);
    const E = new Float32Array(MAX_EDGES * 4);
    const Wd = new Float32Array(MAX_EDGES * 4);
    const G = new Float32Array(MAX_EDGES);
    edges.forEach((e, i) => {
      E.set([e.a[0] * CELL, e.a[1] * CELL, e.n[0], e.n[1]], i * 4);
      Wd.set([e.ba[0], e.ba[1], e.bb[0], e.bb[1]], i * 4);
      G[i] = e.gable ? 1 : 0;
    });
    const b = bounds(shape);
    const pad = 4;
    const [x0, y0, x1, y1] = [b.x0 * CELL - pad, b.y0 * CELL - pad, b.x1 * CELL + pad, b.y1 * CELL + pad];
    const geometry = new P.Geometry({ attributes: { aPosition: [x0, y0, x1, y0, x1, y1, x0, y1] }, indexBuffer: [0, 1, 2, 0, 2, 3] });
    const c = o.tint;
    const shader = P.Shader.from({
      gl: { vertex: ROOF_VERTEX, fragment: ROOF_FRAGMENT },
      resources: {
        uTex: texture.source,
        roofUniforms: {
          uE: { value: E, type: "vec4<f32>", size: MAX_EDGES },
          uW: { value: Wd, type: "vec4<f32>", size: MAX_EDGES },
          uG: { value: G, type: "vec4<f32>", size: MAX_EDGES / 4 },
          uCount: { value: edges.length, type: "f32" },
          uMode: { value: o.mode, type: "f32" },
          uTile: { value: o.tile, type: "f32" },
          uTint: { value: [(c >> 16) / 255, ((c >> 8) & 255) / 255, (c & 255) / 255], type: "vec3<f32>" },
          uSun: { value: o.sun ?? [0, 0, 1], type: "vec3<f32>" },
          uPitch: { value: o.pitch ?? 0, type: "f32" },
          uShade: { value: o.shade ?? 0, type: "f32" },
        },
      },
    });
    this.gpu.push({ geometry, shader });
    return new P.Mesh({ geometry, shader });
  }

  // ───────────── Sombra ─────────────

  /**
   * As sombras do andar, numa textura de baixa resolução (borda suave de graça) e desfocada: cada construção com
   * telhado projeta o contorno do beiral arrastado para longe do sol; as sem telhado (muralha, pátio), cada parede.
   * Tudo opaco na textura e a transparência no sprite: onde duas sombras se cruzam, não escurece em dobro.
   */
  private drawShadows(houses: House[], opts: HouseDrawOptions) {
    const P = this.P;
    const { day } = opts;
    const sprite = this.shadowSprite;
    if (day.shadowStrength <= 0 || !houses.length) {
      sprite.visible = false;
      return;
    }
    const w = Math.ceil(opts.cols * SHADOW_RES);
    const h = Math.ceil(opts.rows * SHADOW_RES);
    if (!this.shadowRT || this.shadowRT.width !== w || this.shadowRT.height !== h) {
      this.shadowRT?.destroy(true);
      this.shadowRT = P.RenderTexture.create({ width: w, height: h, scaleMode: "linear" });
    }
    const g = new P.Graphics();
    const k = SHADOW_RES;
    const px = (pts: Pt[]) => pts.flatMap((p) => [p[0] * k, p[1] * k]);
    // Varre um polígono ao longo do deslocamento da sombra: ele, ele deslocado, e cada lado arrastado (exato para
    // qualquer formato).
    const sweep = (pts: Pt[], dx: number, dy: number, closed: boolean) => {
      const moved = pts.map(([x, y]) => [x + dx, y + dy] as Pt);
      if (closed) g.poly(px(pts), true).poly(px(moved), true);
      const n = closed ? pts.length : pts.length - 1;
      for (let i = 0; i < n; i++) {
        const a = pts[i]!;
        const b = pts[(i + 1) % pts.length]!;
        g.poly(px([a, b, [b[0] + dx, b[1] + dy], [a[0] + dx, a[1] + dy]]), true);
      }
    };
    for (const house of houses) {
      const d = houseDims(house);
      const roofed = hasRoof(house);
      // Casa mais alta, sombra mais comprida (a altura média do telhado, ou o alto da parede).
      const height = roofed ? d.wallHeight + (d.roofShape === "quatro" || d.roofShape === "duas" ? d.rise / 2 : d.rise) : d.wallTop;
      const reach = (SHADOW_PER_M * height * day.shadowLength) / CELL;
      const dx = -day.sun[0] * reach;
      const dy = -day.sun[1] * reach;
      if (roofed) sweep(offsetOutline(house.outline, d.eave), dx, dy, true);
      else
        for (const chain of wallChains(house)) {
          // Cada trecho de parede como um bloco da espessura dela (o pátio de dentro fica ao sol).
          const l = offsetLine(chain.points, chain.loop, d.wallThickness / 2);
          const r = offsetLine(chain.points, chain.loop, -d.wallThickness / 2);
          const n = chain.points.length;
          for (let i = 0; i < (chain.loop ? n : n - 1); i++) {
            const j = (i + 1) % n;
            sweep([l[i]!, l[j]!, r[j]!, r[i]!], dx, dy, true);
          }
        }
    }
    g.fill({ color: 0xffffff });
    g.filters = [new P.BlurFilter({ strength: 2, quality: 2 })];
    opts.renderer.render({ container: g, target: this.shadowRT, clear: true, clearColor: [0, 0, 0, 0] });
    g.filters[0]?.destroy();
    g.destroy();
    sprite.texture = this.shadowRT;
    sprite.scale.set(CELL / SHADOW_RES);
    sprite.tint = 0x000000;
    sprite.alpha = 0.45 * day.shadowStrength;
    sprite.visible = true;
  }
}

/** O quanto a linha vira na quina i (0 = reta, π/2 = quina reta). Nas pontas de uma linha aberta, 0. */
function turnAt(points: Pt[], loop: boolean, i: number): number {
  const n = points.length;
  if (!loop && (i <= 0 || i >= n - 1)) return 0;
  const a = points[(i - 1 + n) % n]!;
  const b = points[i]!;
  const c = points[(i + 1) % n]!;
  const a1 = Math.atan2(b[1] - a[1], b[0] - a[0]);
  const a2 = Math.atan2(c[1] - b[1], c[0] - b[0]);
  let t = Math.abs(a2 - a1);
  if (t > Math.PI) t = 2 * Math.PI - t;
  return t;
}

const normalize3 = (v: [number, number, number]): [number, number, number] => {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};
const rgb = (r: number, g: number, b: number) => {
  const c = (v: number) => Math.round(Math.min(1, Math.max(0, v)) * 255);
  return (c(r) << 16) | (c(g) << 8) | c(b);
};
/** Clareia (k > 1) ou escurece (k < 1) uma cor. */
const shade = (c: number, k: number) => rgb((((c >> 16) & 255) / 255) * k, (((c >> 8) & 255) / 255) * k, ((c & 255) / 255) * k);
