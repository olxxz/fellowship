// Camada desenhada pela placa de vídeo (PixiJS/WebGL) por cima das fichas: desenhos e áreas, névoa de guerra, réguas,
// a prévia do que está sendo feito e (para o mestre ajustando a cena) as paredes, portas e luzes. As fichas e as imagens continuam em HTML (acessíveis por teclado e leitor de
// tela, e baratas depois que a vista saiu do React). A biblioteca só baixa quando o mapa abre.
//
// Nada aqui roda sozinho: o mapa chama setView/set* e render() quando algo muda, e a camada desenha um quadro.
import type { MapDrawing, MapFogOp, MapLight, MapWall } from "@fellowship/db";
import type * as PIXI from "pixi.js";
import { areaPolygon, type Pt } from "@/lib/map/geometry";

export interface LayerView {
  x: number;
  y: number;
  z: number;
}

/** Régua ao vivo (a sua ou a de outra pessoa). */
export interface RulerDraw {
  id: string;
  points: Pt[];
  color: string;
  label: string;
}

export type FogOpLike = Pick<MapFogOp, "mode" | "shape" | "points" | "radius"> & { id: number };
export type DrawingLike = Pick<MapDrawing, "id" | "kind" | "points" | "color" | "width" | "mestre">;

/** O que está sendo feito agora (só nesta tela). */
export type Preview =
  | { kind: "desenho"; drawing: DrawingLike; label?: string }
  | { kind: "anel"; at: Pt; r: number; color?: string }
  | null;

const FOG_COLOR = 0x0b0b0f;
/** Contorno das áreas, em quadrados (4 px a 100%). */
const AREA_LINE = 0.04;

const toColor = (hex: string) => Number.parseInt(hex.replace("#", ""), 16) || 0xffffff;

export class MapLayer {
  private readonly app: PIXI.Application;
  private readonly P: typeof PIXI;
  private readonly cell: number;
  private readonly world: PIXI.Container;
  private readonly drawingsLayer: PIXI.Container;
  private readonly structure: PIXI.Graphics;
  private structureKey: unknown = null;
  private readonly previewWorld: PIXI.Graphics;
  private readonly fogRoot: PIXI.Container;
  private readonly fogBase: PIXI.Graphics;
  private readonly fogWorld: PIXI.Container;
  private readonly fogFilter: PIXI.AlphaFilter;
  private readonly screenLines: PIXI.Graphics;
  private readonly labels: PIXI.Container;
  private readonly drawn = new Map<string, { g: PIXI.Graphics; d: DrawingLike }>();
  private readonly fogDrawn = new Map<number, { g: PIXI.Graphics; op: FogOpLike }>();
  private readonly labelPool: Array<{ box: PIXI.Graphics; text: PIXI.Text }> = [];
  private view: LayerView = { x: 0, y: 0, z: 1 };
  private rulers: RulerDraw[] = [];
  private preview: Preview = null;
  private frame = 0;
  private destroyed = false;
  private readonly ro: ResizeObserver;

  private constructor(P: typeof PIXI, app: PIXI.Application, host: HTMLElement, cell: number) {
    this.P = P;
    this.app = app;
    this.cell = cell;
    this.world = new P.Container();
    this.drawingsLayer = new P.Container();
    this.structure = new P.Graphics();
    this.previewWorld = new P.Graphics();
    this.world.addChild(this.drawingsLayer, this.structure, this.previewWorld);

    // Névoa: desenhada numa textura à parte (o filtro faz isso), onde "revelar" apaga (blend erase) a cobertura.
    this.fogRoot = new P.Container();
    this.fogBase = new P.Graphics();
    this.fogWorld = new P.Container();
    this.fogFilter = new P.AlphaFilter({ alpha: 1 });
    this.fogRoot.filters = [this.fogFilter];
    this.fogRoot.addChild(this.fogBase, this.fogWorld);
    this.fogRoot.visible = false;

    this.screenLines = new P.Graphics();
    this.labels = new P.Container();
    app.stage.addChild(this.world, this.fogRoot, this.screenLines, this.labels);

    this.ro = new ResizeObserver(() => this.resize(host.clientWidth, host.clientHeight));
    this.ro.observe(host);
    this.resize(host.clientWidth, host.clientHeight);
  }

  /** Cria a camada dentro de `host` (que ocupa o mapa todo). Sem WebGL, rejeita. */
  static async create(host: HTMLElement, cell: number): Promise<MapLayer> {
    const P = await import("pixi.js");
    const app = new P.Application();
    await app.init({
      width: Math.max(1, host.clientWidth),
      height: Math.max(1, host.clientHeight),
      backgroundAlpha: 0,
      antialias: true,
      autoStart: false,
      autoDensity: true,
      resolution: Math.min(2, window.devicePixelRatio || 1),
      preference: "webgl",
    });
    app.canvas.setAttribute("aria-hidden", "true");
    host.appendChild(app.canvas);
    return new MapLayer(P, app, host, cell);
  }

  destroy() {
    if (this.destroyed) return;
    this.destroyed = true;
    cancelAnimationFrame(this.frame);
    this.ro.disconnect();
    this.app.destroy({ removeView: true }, { children: true, texture: true, textureSource: true });
  }

  /** Pede um quadro (vários pedidos no mesmo quadro viram um desenho só). */
  render() {
    if (this.destroyed || this.frame) return;
    this.frame = requestAnimationFrame(() => {
      this.frame = 0;
      this.draw();
    });
  }

  /** Desenha agora (o mapa chama dentro do próprio quadro, junto com o resto da vista). */
  renderNow() {
    if (this.destroyed) return;
    cancelAnimationFrame(this.frame);
    this.frame = 0;
    this.draw();
  }

  setView(v: LayerView) {
    this.view = v;
    for (const c of [this.world, this.fogWorld]) {
      c.position.set(v.x, v.y);
      c.scale.set(v.z);
    }
  }

  /** Desenhos da cena, na ordem (refaz só os que mudaram). */
  setDrawings(list: readonly DrawingLike[]) {
    const keep = new Set<string>();
    this.drawingsLayer.removeChildren();
    for (const d of list) {
      keep.add(d.id);
      let entry = this.drawn.get(d.id);
      if (!entry) {
        entry = { g: new this.P.Graphics(), d };
        this.drawShape(entry.g, d);
        this.drawn.set(d.id, entry);
      } else if (entry.d !== d) {
        entry.d = d;
        this.drawShape(entry.g, d);
      }
      this.drawingsLayer.addChild(entry.g);
    }
    for (const [id, e] of this.drawn) {
      if (keep.has(id)) continue;
      e.g.destroy();
      this.drawn.delete(id);
    }
  }

  /** Névoa da cena: ligada ou não, as pinceladas em ordem, e se quem vê é o mestre (translúcida para ele). */
  setFog(on: boolean, ops: readonly FogOpLike[], master: boolean) {
    this.fogRoot.visible = on;
    this.fogFilter.alpha = master ? 0.45 : 1;
    // "Revelar tudo" é sempre a primeira (ela apaga as anteriores): sem cobertura de base.
    const first = ops[0];
    this.fogBase.visible = !(first?.shape === "tudo" && first.mode === "revelar");
    const keep = new Set<number>();
    this.fogWorld.removeChildren();
    for (const op of ops) {
      if (op.shape === "tudo") continue;
      keep.add(op.id);
      let entry = this.fogDrawn.get(op.id);
      if (!entry) {
        entry = { g: new this.P.Graphics(), op };
        this.drawFogOp(entry.g, op);
        this.fogDrawn.set(op.id, entry);
      } else if (entry.op !== op) {
        entry.op = op;
        this.drawFogOp(entry.g, op);
      }
      this.fogWorld.addChild(entry.g);
    }
    for (const [id, e] of this.fogDrawn) {
      if (keep.has(id)) continue;
      e.g.destroy();
      this.fogDrawn.delete(id);
    }
  }

  /**
   * Paredes, portas e luzes da cena (o mestre ajustando a cena vê; o resto, não). Parede em azul, objeto em lilás,
   * porta fechada em laranja e aberta em verde; a luz é um círculo do alcance dela, na cor dela.
   */
  setStructure(walls: readonly MapWall[], lights: readonly MapLight[], visible: boolean) {
    this.structure.visible = visible;
    const key = visible ? [walls, lights] : null;
    if (!visible || (Array.isArray(this.structureKey) && this.structureKey[0] === walls && this.structureKey[1] === lights)) return;
    this.structureKey = key;
    const g = this.structure;
    const c = this.cell;
    g.clear();
    for (const l of lights) {
      g.circle(l.x * c, l.y * c, l.raio * c).fill({ color: toColor(l.cor), alpha: 0.07 });
      g.circle(l.x * c, l.y * c, l.raio * c).stroke({ width: 0.03 * c, color: toColor(l.cor), alpha: 0.35 });
      g.circle(l.x * c, l.y * c, 0.12 * c).fill({ color: toColor(l.cor), alpha: 0.9 });
    }
    for (const w of walls) {
      if (w.points.length < 2) continue;
      const [x0, y0] = w.points[0]!;
      g.moveTo(x0 * c, y0 * c);
      for (let i = 1; i < w.points.length; i++) g.lineTo(w.points[i]![0] * c, w.points[i]![1] * c);
      const door = w.kind === "porta";
      g.stroke({
        width: (door ? 0.16 : 0.08) * c,
        color: door ? (w.aberta ? 0x7ee0a1 : 0xf2994a) : w.kind === "objeto" ? 0xb38cff : 0x5ad1ff,
        alpha: door && w.aberta ? 0.7 : 0.95,
        cap: "round",
        join: "round",
      });
    }
  }

  setOverlay(rulers: RulerDraw[], preview: Preview) {
    this.rulers = rulers;
    this.preview = preview;
  }

  private resize(w: number, h: number) {
    if (this.destroyed || w <= 0 || h <= 0) return;
    this.app.renderer.resize(w, h);
    this.fogBase.clear().rect(0, 0, w, h).fill(FOG_COLOR);
    // A textura da névoa do tamanho da tela (sem medir o conteúdo a cada quadro).
    this.fogRoot.filterArea = new this.P.Rectangle(0, 0, w, h);
    this.render();
  }

  private px(p: Pt): [number, number] {
    return [p[0] * this.cell, p[1] * this.cell];
  }

  private toScreen(p: Pt): [number, number] {
    const v = this.view;
    return [v.x + p[0] * this.cell * v.z, v.y + p[1] * this.cell * v.z];
  }

  /** Traço livre suavizado (curvas pelos pontos do meio) ou área preenchida com contorno. */
  private drawShape(g: PIXI.Graphics, d: DrawingLike) {
    g.clear();
    const color = toColor(d.color);
    const pts = (d.points as readonly Pt[]).map((p) => this.px(p));
    if (pts.length === 0) return;
    // Anotação só do mestre: tracejada não existe no Graphics; fica mais apagada.
    const alpha = d.mestre ? 0.6 : 1;
    if (d.kind === "traco") {
      const w = d.width * this.cell;
      if (pts.length === 1) {
        g.circle(pts[0]![0], pts[0]![1], w / 2).fill({ color, alpha });
        return;
      }
      g.moveTo(pts[0]![0], pts[0]![1]);
      for (let i = 1; i < pts.length - 1; i++) {
        const [x, y] = pts[i]!;
        const [nx, ny] = pts[i + 1]!;
        g.quadraticCurveTo(x, y, (x + nx) / 2, (y + ny) / 2);
      }
      const last = pts[pts.length - 1]!;
      g.lineTo(last[0], last[1]);
      g.stroke({ width: w, color, alpha, cap: "round", join: "round" });
      return;
    }
    const a = (d.points as readonly Pt[])[0]!;
    const b = (d.points as readonly Pt[])[1] ?? a;
    const line = { width: AREA_LINE * this.cell, color, alpha: 0.95 * alpha, join: "round" as const };
    const fill = { color, alpha: 0.18 * alpha };
    if (d.kind === "circulo") {
      const r = Math.hypot(b[0] - a[0], b[1] - a[1]) * this.cell;
      const [cx, cy] = this.px(a);
      g.circle(cx, cy, r).fill(fill).stroke(line);
      g.circle(cx, cy, AREA_LINE * this.cell * 1.5).fill({ color, alpha });
      return;
    }
    const poly = areaPolygon(d.kind, a, b, d.width);
    if (!poly || poly.length < 3) return;
    g.poly(poly.flatMap((p) => this.px(p))).fill(fill).stroke(line);
  }

  private drawFogOp(g: PIXI.Graphics, op: FogOpLike) {
    g.clear();
    // Revelar apaga a cobertura (dentro da textura da névoa); esconder pinta de novo.
    g.blendMode = op.mode === "revelar" ? "erase" : "normal";
    const color = op.mode === "revelar" ? 0xffffff : FOG_COLOR;
    const pts = (op.points as readonly Pt[]).map((p) => this.px(p));
    if (pts.length === 0) return;
    if (op.shape === "retangulo") {
      const [a, b] = [pts[0]!, pts[1] ?? pts[0]!];
      g.rect(Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1])).fill(color);
      return;
    }
    const r = op.radius * this.cell;
    if (pts.length === 1) {
      g.circle(pts[0]![0], pts[0]![1], r).fill(color);
      return;
    }
    g.moveTo(pts[0]![0], pts[0]![1]);
    for (let i = 1; i < pts.length; i++) g.lineTo(pts[i]![0], pts[i]![1]);
    g.stroke({ width: r * 2, color, cap: "round", join: "round" });
  }

  private label(i: number, text: string, x: number, y: number, color: number) {
    let item = this.labelPool[i];
    if (!item) {
      item = {
        box: new this.P.Graphics(),
        text: new this.P.Text({
          text: "",
          style: { fontFamily: "system-ui, -apple-system, Segoe UI, sans-serif", fontSize: 13, fontWeight: "600", fill: 0xffffff },
          resolution: Math.min(2, window.devicePixelRatio || 1),
        }),
      };
      this.labelPool.push(item);
      this.labels.addChild(item.box, item.text);
    }
    if (item.text.text !== text) item.text.text = text;
    const w = item.text.width + 14;
    const h = item.text.height + 6;
    // Ao lado do ponto, sem sair da tela.
    const bx = Math.min(Math.max(4, x + 14), this.app.screen.width - w - 4);
    const by = Math.min(Math.max(4, y - h - 10), this.app.screen.height - h - 4);
    item.box.clear().roundRect(bx, by, w, h, 6).fill({ color: 0x141418, alpha: 0.92 }).stroke({ width: 1.5, color, alpha: 0.9 });
    item.text.position.set(bx + 7, by + 3);
    item.box.visible = true;
    item.text.visible = true;
  }

  private draw() {
    const v = this.view;
    // Prévia no mundo (o traço ou a área sendo feitos) e o que fica em pixels da tela (réguas, anéis, rótulos).
    this.previewWorld.clear();
    this.screenLines.clear();
    let n = 0;
    const pv = this.preview;
    if (pv?.kind === "desenho") {
      this.drawShape(this.previewWorld, pv.drawing);
      const pts = pv.drawing.points as readonly Pt[];
      if (pv.label && pts.length) {
        const [x, y] = this.toScreen(pts[pts.length - 1]!);
        this.label(n++, pv.label, x, y, toColor(pv.drawing.color));
      }
    } else if (pv?.kind === "anel") {
      const [x, y] = this.toScreen(pv.at);
      const r = Math.max(3, pv.r * this.cell * v.z);
      this.screenLines.circle(x, y, r).stroke({ width: 3, color: 0x000000, alpha: 0.5 });
      this.screenLines.circle(x, y, r).stroke({ width: 1.5, color: pv.color ? toColor(pv.color) : 0xffffff });
    }
    for (const r of this.rulers) {
      if (r.points.length < 2) continue;
      const color = toColor(r.color);
      const pts = r.points.map((p) => this.toScreen(p));
      for (const [width, c, alpha] of [
        [6, 0x000000, 0.45],
        [3, color, 1],
      ] as const) {
        this.screenLines.moveTo(pts[0]![0], pts[0]![1]);
        for (let i = 1; i < pts.length; i++) this.screenLines.lineTo(pts[i]![0], pts[i]![1]);
        this.screenLines.stroke({ width, color: c, alpha, cap: "round", join: "round" });
      }
      for (const [x, y] of [pts[0]!, pts[pts.length - 1]!]) this.screenLines.circle(x, y, 5).fill(color).stroke({ width: 2, color: 0x000000, alpha: 0.5 });
      const end = pts[pts.length - 1]!;
      this.label(n++, r.label, end[0], end[1], color);
    }
    for (let i = n; i < this.labelPool.length; i++) {
      this.labelPool[i]!.box.visible = false;
      this.labelPool[i]!.text.visible = false;
    }
    this.app.render();
  }
}
