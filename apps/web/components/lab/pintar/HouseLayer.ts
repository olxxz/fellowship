// O desenho das casas no editor de mapas (a geometria está em lib/map/paint/houses.ts).
//
// Cada casa vira quatro coisas, em camadas diferentes do mapa:
// - o piso (textura repetida no retângulo), embaixo de tudo;
// - as paredes (a faixa do topo de parede ao longo de cada lado), com porta e janela nos quadrados escolhidos;
// - a sombra da casa no chão, para o lado oposto ao sol;
// - o telhado de quatro águas, na camada de cima: cada água recebe a textura do material e fica mais clara ou mais
//   escura conforme está virada para o sol (é a luz do editor, não pintada). Some quando o mestre quer ver dentro.

import type * as PIXI from "pixi.js";
import { CELL, DOOR_URL, FLOORS, ROOFS, WALLS, WINDOW_URL } from "@/lib/map/paint/catalog";
import type { DayLight } from "@/lib/map/paint/daylight";
import { houseDims, roofPlanes, sideLength, sideLine, wallPieces, type House } from "@/lib/map/paint/houses";
import { cleanAlpha, makeTileable, makeTileableX, neutralize, trimRows, type Pixels } from "@/lib/map/paint/pixels";
import { loadPixels, toCanvas } from "./images";

/**
 * O quanto a sombra da casa se afasta, por metro de altura e por unidade de "comprimento de sombra" do sol. As outras
 * medidas (espessura da parede, beiral, inclinação, formato do telhado) são de cada casa: houseDims().
 */
const SHADOW_PER_M = CELL * 0.18;

interface Textures {
  floors: Record<string, PIXI.Texture>;
  roofs: Record<string, PIXI.Texture>;
  walls: Record<string, PIXI.Texture>;
  /** As mesmas texturas em tons de cinza claros: com uma cor escolhida, o editor pinta por cima (madeira azul…). */
  neutral: { floors: Record<string, PIXI.Texture>; roofs: Record<string, PIXI.Texture>; walls: Record<string, PIXI.Texture> };
  door: PIXI.Texture;
  window: PIXI.Texture;
}

export class HouseLayer {
  readonly floors: PIXI.Container;
  readonly walls: PIXI.Container;
  readonly shadows: PIXI.Container;
  readonly roofs: PIXI.Container;
  private readonly P: typeof PIXI;
  private readonly tex: Textures;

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
    const [floors, roofs, wall, door, win] = await Promise.all([
      Promise.all(FLOORS.map(async (f) => [f.id, await tile(f.url)] as const)),
      Promise.all(ROOFS.map(async (r) => [r.id, await tile(r.url)] as const)),
      Promise.all(WALLS.map(async (w) => [w.id, both(makeTileableX(trimRows(await loadPixels(w.url))))] as const)),
      piece(DOOR_URL),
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
      window: win,
    });
  }

  /**
   * Outra camada de casas com as mesmas texturas (uma por andar). Só a primeira (a de load) apaga as texturas no
   * destroy; as outras apagam só os próprios desenhos.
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
    // A sombra das casas tem borda suave (luz de verdade não faz sombra de borda dura a essa distância). É desenhada
    // em camadas (drawShadow), não com filtro de desfoque: o filtro nesta camada sumia com a sombra.
  }

  /**
   * Redesenha todas as casas. `hideRoof`: a casa cujo telhado some (a que o mestre está editando); `showRoofs`:
   * falso esconde todos. `highLight`: a luz que chega no alto num ponto (ambiente e lampiões altos).
   */
  draw(houses: House[], opts: { hideRoof: number | null; showRoofs: boolean; day: DayLight; covered?: Set<number>; litAbove?: Set<number>; highLight: (x: number, y: number, height: number) => [number, number, number] }) {
    for (const c of [this.floors, this.walls, this.shadows, this.roofs]) c.removeChildren().forEach((d) => d.destroy({ children: true }));
    for (const h of houses) {
      this.drawFloor(h);
      this.drawWalls(h);
      this.drawShadow(h, opts.day);
      // Casa com outra em cima: o telhado vira laje (é o chão do andar de cima, e aparece em volta dele).
      if (opts.showRoofs && opts.hideRoof !== h.id) this.drawRoof(opts.covered?.has(h.id) ? { ...h, roofShape: "laje" } : h, opts.day, opts.litAbove?.has(h.id) ? () => [1, 1, 1] : opts.highLight);
    }
  }

  destroy() {
    for (const c of [this.floors, this.walls, this.shadows, this.roofs]) c.destroy({ children: true });
    if (!this.ownsTextures) return;
    const n = this.tex.neutral;
    for (const t of [...Object.values(this.tex.floors), ...Object.values(this.tex.roofs), ...Object.values(this.tex.walls), this.tex.door, this.tex.window, ...Object.values(n.floors), ...Object.values(n.roofs), ...Object.values(n.walls)]) t.destroy(true);
  }

  /** A textura de um material e a cor que vai por cima: a natural (sem cor) ou a neutra pintada na cor escolhida. */
  private material(kind: "floors" | "roofs" | "walls", id: string, color: number | undefined) {
    const set = color === undefined ? this.tex[kind] : this.tex.neutral[kind];
    return { texture: set[id] ?? Object.values(set)[0]!, tint: color ?? 0xffffff };
  }

  private drawFloor(h: House) {
    const m = this.material("floors", h.floor, h.colors?.floor);
    const s = new this.P.TilingSprite({ texture: m.texture, width: h.w * CELL, height: h.h * CELL });
    s.tint = m.tint;
    s.position.set(h.x * CELL, h.y * CELL);
    this.floors.addChild(s);
  }

  private drawWalls(h: House) {
    const WALL = CELL * houseDims(h).wallThickness;
    const wallColor = h.colors?.wall;
    const wallTex = this.material("walls", h.wall ?? WALLS[0]!.id, wallColor).texture;
    const pieces: PIXI.Container[] = [];
    for (const piece of wallPieces(h)) {
      const [[ax, ay], [, by]] = sideLine(h, piece.side);
      const horizontal = ay === by;
      const n = sideLength(h, piece.side);
      const op = piece.opening;
      // A parede corre por baixo de tudo, menos onde há porta (a porta é o vão).
      if (op?.kind !== "porta") {
        const extraA = piece.from === 0 ? WALL / 2 : 0;
        const extraB = piece.to === n ? WALL / 2 : 0;
        const len = (piece.to - piece.from) * CELL + extraA + extraB;
        const s = new this.P.TilingSprite({ texture: wallTex, width: len, height: WALL });
        s.tileScale.set(WALL / wallTex.height);
        s.tint = wallColor ?? 0xffffff;
        s.anchor.set(0, 0.5);
        if (horizontal) s.position.set((ax + piece.from) * CELL - extraA, ay * CELL);
        else {
          s.position.set(ax * CELL, (ay + piece.from) * CELL - extraA);
          s.rotation = Math.PI / 2;
        }
        pieces.push(s);
      }
      if (!op) continue;
      // Janela por cima da parede; porta no vão. Porta aberta: a folha gira 90° para dentro, presa numa ponta.
      const sp = new this.P.Sprite(op.kind === "porta" ? this.tex.door : this.tex.window);
      sp.anchor.set(0.5);
      sp.scale.set(CELL / sp.texture.width);
      const mid = piece.from + 0.5;
      const px = (horizontal ? ax + mid : ax) * CELL;
      const py = (horizontal ? ay : ay + mid) * CELL;
      sp.position.set(px, py);
      sp.rotation = horizontal ? 0 : Math.PI / 2;
      if (op.kind === "porta" && op.aberta) {
        // Para dentro da casa: o lado oposto ao lado da parede.
        const inward = piece.side === "n" ? [0, 1] : piece.side === "s" ? [0, -1] : piece.side === "o" ? [1, 0] : [-1, 0];
        const hinge = horizontal ? [px - CELL / 2, py] : [px, py - CELL / 2];
        sp.rotation += Math.PI / 2;
        sp.position.set(hinge[0]! + (horizontal ? CELL * 0.08 : 0) + inward[0]! * CELL * 0.45, hinge[1]! + (horizontal ? 0 : CELL * 0.08) + inward[1]! * CELL * 0.45);
      }
      pieces.push(sp);
    }
    // Postes nos quatro cantos: a parede não termina num corte seco.
    const posts = new this.P.Graphics();
    const r = WALL * 0.75;
    for (const [cx, cy] of [
      [h.x, h.y],
      [h.x + h.w, h.y],
      [h.x, h.y + h.h],
      [h.x + h.w, h.y + h.h],
    ])
      posts.roundRect(cx! * CELL - r, cy! * CELL - r, r * 2, r * 2, r * 0.3);
    posts.fill({ color: wallColor ?? 0x5b412b }).stroke({ width: 4, color: 0x24170e, alpha: 0.9 });
    pieces.push(posts);
    this.walls.addChild(...pieces);
  }

  /** A sombra: o contorno do telhado e a mesma forma empurrada para longe do sol, ligados (o "volume" da casa). */
  private drawShadow(h: House, day: DayLight) {
    if (day.shadowStrength <= 0) return;
    const d = houseDims(h);
    const EAVE = CELL * d.eave;
    // Casa mais alta, sombra mais comprida (a altura média do telhado).
    const reach = SHADOW_PER_M * (d.wallHeight + d.rise / 2);
    const x0 = h.x * CELL - EAVE;
    const y0 = h.y * CELL - EAVE;
    const x1 = (h.x + h.w) * CELL + EAVE;
    const y1 = (h.y + h.h) * CELL + EAVE;
    const dx = -day.sun[0] * reach * day.shadowLength;
    const dy = -day.sun[1] * reach * day.shadowLength;
    // Borda suave: a mesma forma em camadas, da maior (bem clara) à menor; somadas, escurecem para dentro.
    const g = new this.P.Graphics();
    const layers = 6;
    const spread = CELL * 0.08;
    for (let k = 0; k < layers; k++) {
      const grow = (layers / 2 - k) * spread;
      const pts: Array<[number, number]> = [
        [x0 - grow, y0 - grow],
        [x1 + grow, y0 - grow],
        [x1 + grow, y1 + grow],
        [x0 - grow, y1 + grow],
      ];
      const hull = convexHull([...pts, ...pts.map(([x, y]) => [x + dx, y + dy] as [number, number])]);
      g.poly(hull.flat(), true).fill({ color: 0x000000, alpha: (0.45 * day.shadowStrength) / layers });
    }
    this.shadows.addChild(g);
  }

  private drawRoof(h: House, day: DayLight, highLight: (x: number, y: number, height: number) => [number, number, number]) {
    const P = this.P;
    const d = houseDims(h);
    const EAVE = CELL * d.eave;
    const PITCH = d.roofShape === "laje" ? 0 : (d.roofPitch * Math.PI) / 180;
    const mat = this.material("roofs", h.roof, h.colors?.roof);
    const tex = mat.texture;
    const [mr, mg, mb] = [(mat.tint >> 16) / 255, ((mat.tint >> 8) & 255) / 255, (mat.tint & 255) / 255];
    const x0 = h.x * CELL - EAVE;
    const y0 = h.y * CELL - EAVE;
    const x1 = (h.x + h.w) * CELL + EAVE;
    const y1 = (h.y + h.h) * CELL + EAVE;
    const cx = (x0 + x1) / 2;
    const cy = (y0 + y1) / 2;
    const size = Math.hypot(x1 - x0, y1 - y0) + CELL;
    // Só as luzes acima da cumeeira iluminam o telhado.
    const [ar, ag, ab] = highLight(cx, cy, d.ridge);
    // A luz de cada água: o quanto ela está virada para o sol (com o sol baixo, a diferença é maior). De noite, igual.
    const sunL = normalize3([day.sun[0], day.sun[1], Math.max(day.elevation, 0.2) * 1.4]);
    const roof = new P.Container();
    const planes = roofPlanes(d.roofShape, x0, y0, x1, y1);
    for (const plane of planes) {
      const n = normalize3([plane.facing[0] * Math.sin(PITCH), plane.facing[1] * Math.sin(PITCH), Math.cos(PITCH)]);
      // Virada para o sol: luz cheia; de costas: uns 60%. (Multiplicar só escurece, então o máximo é a cor da textura.)
      const facing = n[0] * sunL[0] + n[1] * sunL[1] + n[2] * sunL[2];
      const direct = Math.min(1, Math.max(0.55, 0.62 + 0.45 * facing));
      const lit = 0.9 + (direct - 0.9) * day.shadowStrength;
      const group = new P.Container();
      const mask = new P.Graphics().poly(plane.points, true).fill(0xffffff);
      // A textura gira para as fileiras ficarem paralelas ao beiral de cada água.
      const s = new P.TilingSprite({ texture: tex, width: size, height: size });
      s.anchor.set(0.5);
      s.position.set(cx, cy);
      s.tileScale.set(0.8);
      // A borda de baixo de cada telha (a que sobrepõe a de baixo) fica virada para o beiral, como num telhado de verdade.
      s.rotation = d.roofShape === "laje" ? 0 : plane.side === "n" ? Math.PI : plane.side === "s" ? 0 : plane.side === "l" ? -Math.PI / 2 : Math.PI / 2;
      s.tint = rgb(ar * lit * mr, ag * lit * mg, ab * lit * mb);
      group.addChild(s, mask);
      group.mask = mask;
      roof.addChild(group);
    }
    // As quinas (espigões e cumeeira) e o contorno do beiral: linhas escuras finas, no estilo dos assets.
    const lines = new P.Graphics();
    for (const plane of planes) lines.poly(plane.points, true);
    lines.stroke({ width: 5, color: 0x3a2a1a, alpha: 0.55 });
    roof.addChild(lines);
    // Laje: a mureta em volta (na cor das paredes), para não parecer um piso solto no alto.
    if (d.roofShape === "laje") {
      const m = CELL * Math.max(0.1, d.wallThickness) * 0.8;
      const wall = new P.Graphics()
        .rect(x0 + m / 2, y0 + m / 2, x1 - x0 - m, y1 - y0 - m)
        .stroke({ width: m, color: h.colors?.wall ?? 0x8a7a66 })
        .rect(x0 + m, y0 + m, x1 - x0 - m * 2, y1 - y0 - m * 2)
        .stroke({ width: 3, color: 0x2a2018, alpha: 0.6 });
      wall.tint = rgb(ar, ag, ab);
      roof.addChild(wall);
    }
    this.roofs.addChild(roof);
  }
}

const normalize3 = (v: [number, number, number]): [number, number, number] => {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};
const rgb = (r: number, g: number, b: number) => {
  const c = (v: number) => Math.round(Math.min(1, Math.max(0, v)) * 255);
  return (c(r) << 16) | (c(g) << 8) | c(b);
};

/** O contorno convexo de um conjunto de pontos (algoritmo da corrente monótona). */
function convexHull(points: Array<[number, number]>): Array<[number, number]> {
  const p = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o: [number, number], a: [number, number], b: [number, number]) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower: Array<[number, number]> = [];
  for (const q of p) {
    while (lower.length >= 2 && cross(lower[lower.length - 2]!, lower[lower.length - 1]!, q) <= 0) lower.pop();
    lower.push(q);
  }
  const upper: Array<[number, number]> = [];
  for (const q of [...p].reverse()) {
    while (upper.length >= 2 && cross(upper[upper.length - 2]!, upper[upper.length - 1]!, q) <= 0) upper.pop();
    upper.push(q);
  }
  return [...lower.slice(0, -1), ...upper.slice(0, -1)];
}
