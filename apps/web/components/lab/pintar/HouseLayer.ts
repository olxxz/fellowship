// O desenho das casas no editor de mapas (a geometria está em lib/map/paint/houses.ts).
//
// Cada casa vira quatro coisas, em camadas diferentes do mapa:
// - o piso (textura repetida no retângulo), embaixo de tudo;
// - as paredes (a faixa do topo de parede ao longo de cada lado), com porta e janela nos quadrados escolhidos;
// - a sombra da casa no chão, para o lado oposto ao sol;
// - o telhado de quatro águas, na camada de cima: cada água recebe a textura do material e fica mais clara ou mais
//   escura conforme está virada para o sol (é a luz do editor, não pintada). Some quando o mestre quer ver dentro.

import type * as PIXI from "pixi.js";
import { CELL, DOOR_URL, FLOORS, ROOFS, WALL_URL, WINDOW_URL } from "@/lib/map/paint/catalog";
import type { DayLight } from "@/lib/map/paint/daylight";
import { hipRoof, sideLength, sideLine, wallPieces, type House } from "@/lib/map/paint/houses";
import { cleanAlpha, makeTileable, makeTileableX } from "@/lib/map/paint/pixels";
import { loadPixels, toCanvas } from "./images";

/** Espessura da parede (um quarto de quadrado, ~40 cm), beiral do telhado e inclinação das águas. */
const WALL = CELL * 0.25;
const EAVE = CELL * 0.22;
const PITCH = (40 * Math.PI) / 180;
/** O quanto a sombra da casa se afasta, por unidade de "comprimento de sombra" do sol. */
const SHADOW_REACH = CELL * 0.9;

interface Textures {
  floors: Record<string, PIXI.Texture>;
  roofs: Record<string, PIXI.Texture>;
  wall: PIXI.Texture;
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
    const tile = async (url: string) => repeat(toCanvas(makeTileable(await loadPixels(url))));
    const piece = async (url: string) => {
      const p = await loadPixels(url);
      return new P.Texture({ source: new P.CanvasSource({ resource: toCanvas(cleanAlpha(p, 12)), autoGenerateMipmaps: true }) });
    };
    const [floors, roofs, wall, door, win] = await Promise.all([
      Promise.all(FLOORS.map(async (f) => [f.id, await tile(f.url)] as const)),
      Promise.all(ROOFS.map(async (r) => [r.id, await tile(r.url)] as const)),
      (async () => repeat(toCanvas(makeTileableX(await loadPixels(WALL_URL)))))(),
      piece(DOOR_URL),
      piece(WINDOW_URL),
    ]);
    return new HouseLayer(P, { floors: Object.fromEntries(floors), roofs: Object.fromEntries(roofs), wall, door, window: win });
  }

  private constructor(P: typeof PIXI, tex: Textures) {
    this.P = P;
    this.tex = tex;
    this.floors = new P.Container();
    this.walls = new P.Container();
    this.shadows = new P.Container();
    this.roofs = new P.Container();
    // A sombra das casas é borrada (luz de verdade não faz sombra de borda dura a essa distância).
    this.shadows.filters = [new P.BlurFilter({ strength: 10, quality: 2 })];
  }

  /**
   * Redesenha todas as casas. `hideRoof`: a casa cujo telhado some (a que o mestre está editando); `showRoofs`:
   * falso esconde todos. `highLight`: a luz que chega no alto num ponto (ambiente e lampiões altos).
   */
  draw(houses: House[], opts: { hideRoof: number | null; showRoofs: boolean; day: DayLight; highLight: (x: number, y: number) => [number, number, number] }) {
    for (const c of [this.floors, this.walls, this.shadows, this.roofs]) c.removeChildren().forEach((d) => d.destroy({ children: true }));
    for (const h of houses) {
      this.drawFloor(h);
      this.drawWalls(h);
      this.drawShadow(h, opts.day);
      if (opts.showRoofs && opts.hideRoof !== h.id) this.drawRoof(h, opts.day, opts.highLight);
    }
  }

  destroy() {
    for (const c of [this.floors, this.walls, this.shadows, this.roofs]) c.destroy({ children: true });
    for (const t of [...Object.values(this.tex.floors), ...Object.values(this.tex.roofs), this.tex.wall, this.tex.door, this.tex.window]) t.destroy(true);
  }

  private drawFloor(h: House) {
    const t = this.tex.floors[h.floor] ?? Object.values(this.tex.floors)[0]!;
    const s = new this.P.TilingSprite({ texture: t, width: h.w * CELL, height: h.h * CELL });
    s.position.set(h.x * CELL, h.y * CELL);
    this.floors.addChild(s);
  }

  private drawWalls(h: House) {
    for (const piece of wallPieces(h)) {
      const [[ax, ay], [, by]] = sideLine(h, piece.side);
      const horizontal = ay === by;
      const n = sideLength(h, piece.side);
      if (piece.opening) {
        // Porta e janela: a peça (1 quadrado) no meio do quadrado escolhido, deitada ao longo da parede.
        const sp = new this.P.Sprite(piece.opening.kind === "porta" ? this.tex.door : this.tex.window);
        sp.anchor.set(0.5);
        sp.scale.set(CELL / sp.texture.width);
        const mid = piece.from + 0.5;
        sp.position.set((horizontal ? ax + mid : ax) * CELL, (horizontal ? ay : ay + mid) * CELL);
        sp.rotation = horizontal ? 0 : Math.PI / 2;
        this.walls.addChild(sp);
        continue;
      }
      // Trecho de parede: nas pontas do lado, avança meia espessura para fechar o canto.
      const extraA = piece.from === 0 ? WALL / 2 : 0;
      const extraB = piece.to === n ? WALL / 2 : 0;
      const len = (piece.to - piece.from) * CELL + extraA + extraB;
      const s = new this.P.TilingSprite({ texture: this.tex.wall, width: len, height: WALL });
      s.tileScale.set(WALL / this.tex.wall.height);
      s.anchor.set(0, 0.5);
      if (horizontal) s.position.set((ax + piece.from) * CELL - extraA, ay * CELL);
      else {
        s.position.set(ax * CELL, (ay + piece.from) * CELL - extraA);
        s.rotation = Math.PI / 2;
      }
      this.walls.addChild(s);
    }
  }

  /** A sombra: o contorno do telhado e a mesma forma empurrada para longe do sol, ligados (o "volume" da casa). */
  private drawShadow(h: House, day: DayLight) {
    if (day.shadowStrength <= 0) return;
    const x0 = h.x * CELL - EAVE;
    const y0 = h.y * CELL - EAVE;
    const x1 = (h.x + h.w) * CELL + EAVE;
    const y1 = (h.y + h.h) * CELL + EAVE;
    const dx = -day.sun[0] * SHADOW_REACH * day.shadowLength;
    const dy = -day.sun[1] * SHADOW_REACH * day.shadowLength;
    const pts: Array<[number, number]> = [
      [x0, y0],
      [x1, y0],
      [x1, y1],
      [x0, y1],
    ];
    const hull = convexHull([...pts, ...pts.map(([x, y]) => [x + dx, y + dy] as [number, number])]);
    const g = new this.P.Graphics();
    g.poly(hull.flat(), true).fill({ color: 0x000000, alpha: 0.38 * day.shadowStrength });
    this.shadows.addChild(g);
  }

  private drawRoof(h: House, day: DayLight, highLight: (x: number, y: number) => [number, number, number]) {
    const P = this.P;
    const tex = this.tex.roofs[h.roof] ?? Object.values(this.tex.roofs)[0]!;
    const x0 = h.x * CELL - EAVE;
    const y0 = h.y * CELL - EAVE;
    const x1 = (h.x + h.w) * CELL + EAVE;
    const y1 = (h.y + h.h) * CELL + EAVE;
    const cx = (x0 + x1) / 2;
    const cy = (y0 + y1) / 2;
    const size = Math.hypot(x1 - x0, y1 - y0) + CELL;
    const [ar, ag, ab] = highLight(cx, cy);
    // A luz de cada água: o quanto ela está virada para o sol (com o sol baixo, a diferença é maior). De noite, igual.
    const sunL = normalize3([day.sun[0], day.sun[1], Math.max(day.elevation, 0.2) * 1.4]);
    const roof = new P.Container();
    for (const plane of hipRoof(x0, y0, x1, y1)) {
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
      s.rotation = plane.side === "n" ? 0 : plane.side === "s" ? Math.PI : plane.side === "l" ? Math.PI / 2 : -Math.PI / 2;
      s.tint = rgb(ar * lit, ag * lit, ab * lit);
      group.addChild(s, mask);
      group.mask = mask;
      roof.addChild(group);
    }
    // As quinas (espigões e cumeeira) e o contorno do beiral: linhas escuras finas, no estilo dos assets.
    const lines = new P.Graphics();
    for (const plane of hipRoof(x0, y0, x1, y1)) lines.poly(plane.points, true);
    lines.stroke({ width: 5, color: 0x3a2a1a, alpha: 0.55 });
    roof.addChild(lines);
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
