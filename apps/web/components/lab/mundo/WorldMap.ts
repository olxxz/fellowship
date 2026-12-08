// Protótipo do mapa-múndi (laboratório), desenhado pela placa de vídeo com PixiJS.
//
// Os dados são os mesmos nos dois estilos; só o desenho muda:
// - terra e biomas são "máscaras" (canvas com transparência) pintadas com pincel;
// - montanhas, árvores, rios e nomes são listas de coisas.
// Colorido: o mar fica mais claro perto da costa, a praia aparece na borda, cada bioma é uma textura livre
// (Poly Haven, CC0) recortada pela sua máscara, e um relevo sombreado dá volume.
// Pergaminho: papel gerado por código, costa a tinta com as linhas de onda em volta, montanhas e árvores desenhadas.
// O que depende da costa (mar, praia, relevo, tinta) é refeito ao soltar o pincel.
import type * as PIXI from "pixi.js";
import { coastDistance, field, generateWorld, noise2 } from "@/lib/map/worldgen";

export type WorldStyle = "colorido" | "pergaminho";
export type WorldTool = "mover" | "terra" | "apagar" | "grama" | "floresta" | "deserto" | "neve" | "rocha" | "montanhas" | "arvores" | "rio" | "texto";
type Biome = "floresta" | "deserto" | "neve" | "rocha";

export const WORLD_W = 2048;
export const WORLD_H = 1536;
/** As máscaras têm metade da resolução do mundo (o desenho amplia e suaviza). */
const MW = 1024;
const MH = 768;
const BIOMES: Biome[] = ["floresta", "deserto", "neve", "rocha"];
const INK = 0x3a2a1a;

/** Texturas livres (public/lab/texturas, ver CREDITOS.txt) e o tamanho do ladrilho no mundo. */
export const TEXTURES: Record<"praia" | "grama" | Biome, { url: string; tile: number }> = {
  praia: { url: "/lab/texturas/praia.webp", tile: 0.3 },
  grama: { url: "/lab/texturas/grama.webp", tile: 0.28 },
  floresta: { url: "/lab/texturas/floresta.webp", tile: 0.22 },
  deserto: { url: "/lab/texturas/deserto.webp", tile: 0.4 },
  neve: { url: "/lab/texturas/neve.webp", tile: 0.4 },
  rocha: { url: "/lab/texturas/rocha.webp", tile: 0.32 },
};

interface Stamp {
  x: number;
  y: number;
  s: number;
}
interface Label {
  text: string;
  x: number;
  y: number;
  size: number;
}

const canvas = (w: number, h: number) => {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c;
};

export class WorldMap {
  private readonly P: typeof PIXI;
  private readonly app: PIXI.Application;
  private readonly host: HTMLElement;
  private readonly view: PIXI.Container;
  private readonly content: PIXI.Container;
  private readonly colorido: PIXI.Container;
  private readonly pergaminho: PIXI.Container;
  // Máscaras pintadas.
  private readonly land = canvas(MW, MH);
  private readonly biome: Record<Biome, HTMLCanvasElement>;
  private readonly interior = canvas(MW, MH);
  private readonly sea = canvas(MW, MH);
  private readonly ink = canvas(MW, MH);
  private readonly shade = canvas(MW / 2, MH / 2);
  private readonly tex: Record<"land" | "interior" | "sea" | "ink" | "shade" | Biome, PIXI.Texture>;
  // Coisas.
  private mountains: Stamp[] = [];
  private trees: Stamp[] = [];
  private rivers: Array<Array<[number, number]>> = [];
  private labels: Label[] = [];
  private readonly things: Record<WorldStyle, { rivers: PIXI.Graphics; stamps: PIXI.Graphics; labels: PIXI.Container; compass: PIXI.Graphics }>;
  private style: WorldStyle = "colorido";
  private tool: WorldTool = "terra";
  private brush = 40;
  private stroke: { last: [number, number]; river?: Array<[number, number]> } | null = null;
  private pan: { x: number; y: number; vx: number; vy: number } | null = null;
  private readonly fonts: { colorido: string; pergaminho: string };
  private readonly onText: (x: number, y: number) => void;
  private readonly cleanup: Array<() => void> = [];

  static async create(host: HTMLElement, opts: { onText: (x: number, y: number) => void; fonts: { colorido: string; pergaminho: string } }) {
    const P = await import("pixi.js");
    const app = new P.Application();
    await app.init({ resizeTo: host, background: "#0e1a24", antialias: true, autoDensity: true, resolution: Math.min(2, window.devicePixelRatio || 1) });
    host.appendChild(app.canvas);
    const textures = Object.fromEntries(await Promise.all(Object.entries(TEXTURES).map(async ([k, v]) => [k, (await P.Assets.load(v.url)) as PIXI.Texture])));
    await Promise.all([document.fonts.load(`700 32px ${opts.fonts.colorido}`), document.fonts.load(`400 32px ${opts.fonts.pergaminho}`)]).catch(() => undefined);
    return new WorldMap(P, app, host, textures as Record<keyof typeof TEXTURES, PIXI.Texture>, opts);
  }

  private constructor(P: typeof PIXI, app: PIXI.Application, host: HTMLElement, textures: Record<keyof typeof TEXTURES, PIXI.Texture>, opts: { onText: (x: number, y: number) => void; fonts: { colorido: string; pergaminho: string } }) {
    this.P = P;
    this.app = app;
    this.host = host;
    this.onText = opts.onText;
    this.fonts = opts.fonts;
    this.biome = Object.fromEntries(BIOMES.map((b) => [b, canvas(MW, MH)])) as Record<Biome, HTMLCanvasElement>;
    const from = (c: HTMLCanvasElement) => P.Texture.from(c);
    this.tex = {
      land: from(this.land),
      interior: from(this.interior),
      sea: from(this.sea),
      ink: from(this.ink),
      shade: from(this.shade),
      ...(Object.fromEntries(BIOMES.map((b) => [b, from(this.biome[b])])) as Record<Biome, PIXI.Texture>),
    };

    this.view = new P.Container();
    this.content = new P.Container();
    this.view.addChild(this.content);
    app.stage.addChild(this.view);

    const masked = (tex: PIXI.Texture) => {
      const s = new P.Sprite(tex);
      s.scale.set(WORLD_W / MW);
      return s;
    };
    const tiling = (key: keyof typeof TEXTURES) => {
      const t = new P.TilingSprite({ texture: textures[key], width: WORLD_W, height: WORLD_H });
      t.tileScale.set(TEXTURES[key].tile);
      return t;
    };

    // ── Colorido ──
    this.colorido = new P.Container();
    const seaSprite = masked(this.tex.sea);
    const landGroup = new P.Container();
    const landMask = masked(this.tex.land);
    landGroup.addChild(landMask);
    landGroup.mask = landMask;
    landGroup.addChild(tiling("praia"));
    const grassGroup = new P.Container();
    const interiorMask = masked(this.tex.interior);
    grassGroup.addChild(interiorMask, tiling("grama"));
    grassGroup.mask = interiorMask;
    for (const b of BIOMES) {
      const layer = new P.Container();
      const m = masked(this.tex[b]);
      layer.addChild(m, tiling(b));
      layer.mask = m;
      grassGroup.addChild(layer);
    }
    landGroup.addChild(grassGroup);
    const shadeSprite = new P.Sprite(this.tex.shade);
    shadeSprite.scale.set(WORLD_W / (MW / 2));
    shadeSprite.blendMode = "multiply";
    landGroup.addChild(shadeSprite);
    this.colorido.addChild(seaSprite, landGroup);

    // ── Pergaminho ──
    this.pergaminho = new P.Container();
    const paper = new P.Sprite(P.Texture.from(this.paper()));
    paper.scale.set(WORLD_W / (MW / 2));
    const landTint = masked(this.tex.land);
    landTint.tint = 0xb8955a;
    landTint.alpha = 0.22;
    const inkSprite = masked(this.tex.ink);
    this.pergaminho.addChild(paper, landTint, inkSprite);
    this.pergaminho.visible = false;

    const layerSet = (parent: PIXI.Container) => {
      const set = { rivers: new P.Graphics(), stamps: new P.Graphics(), labels: new P.Container(), compass: new P.Graphics() };
      parent.addChild(set.rivers, set.stamps, set.compass, set.labels);
      return set;
    };
    this.things = { colorido: layerSet(this.colorido), pergaminho: layerSet(this.pergaminho) };
    this.content.addChild(this.colorido, this.pergaminho);

    this.bindInput();
    this.fit();
    this.generate("Edoran");
  }

  // ───────────────────────────── Estado público ─────────────────────────────

  setStyle(s: WorldStyle) {
    this.style = s;
    this.colorido.visible = s === "colorido";
    this.pergaminho.visible = s === "pergaminho";
  }
  setTool(t: WorldTool) {
    this.tool = t;
    this.app.canvas.style.cursor = t === "mover" ? "grab" : t === "texto" ? "text" : "crosshair";
  }
  setBrush(r: number) {
    this.brush = r;
  }

  /** Um continente novo a partir de uma semente (apaga o que havia). */
  generate(seed: string) {
    const g = generateWorld(MW / 4, MH / 4, seed);
    const paint = (target: HTMLCanvasElement, f: { w: number; h: number; data: Float32Array }) => {
      const small = canvas(f.w, f.h);
      const sctx = small.getContext("2d")!;
      const img = sctx.createImageData(f.w, f.h);
      for (let i = 0; i < f.data.length; i++) {
        img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = 255;
        img.data[i * 4 + 3] = Math.round(f.data[i]! * 255);
      }
      sctx.putImageData(img, 0, 0);
      const ctx = target.getContext("2d")!;
      ctx.clearRect(0, 0, MW, MH);
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(small, 0, 0, MW, MH);
    };
    paint(this.land, g.land);
    this.roughenCoast();
    for (const b of BIOMES) paint(this.biome[b], g.biomes[b]);
    this.mountains = g.mountains.map((m) => ({ x: m.x * WORLD_W, y: m.y * WORLD_H, s: m.s }));
    this.trees = g.trees.map((t) => ({ x: t.x * WORLD_W, y: t.y * WORLD_H, s: t.s }));
    this.rivers = g.rivers.map((r) => r.map(([x, y]) => [x * WORLD_W, y * WORLD_H] as [number, number]));
    this.labels = [];
    this.refreshAll();
  }

  /** Tudo mar (para desenhar do zero). */
  clear() {
    for (const c of [this.land, ...BIOMES.map((b) => this.biome[b])]) c.getContext("2d")!.clearRect(0, 0, MW, MH);
    this.mountains = [];
    this.trees = [];
    this.rivers = [];
    this.labels = [];
    this.refreshAll();
  }

  addLabel(text: string, x: number, y: number) {
    const t = text.trim().slice(0, 40);
    if (!t) return;
    this.labels.push({ text: t, x, y, size: 34 });
    this.drawThings();
  }

  /** O mapa inteiro em PNG, no estilo atual. */
  async exportPng(): Promise<Blob> {
    const c = this.app.renderer.extract.canvas({ target: this.content, frame: new this.P.Rectangle(0, 0, WORLD_W, WORLD_H), resolution: 1 }) as HTMLCanvasElement;
    return new Promise((ok, fail) => c.toBlob((b) => (b ? ok(b) : fail(new Error("Não deu para gerar a imagem."))), "image/png"));
  }

  destroy() {
    this.cleanup.forEach((f) => f());
    // As texturas de arquivo ficam no cache da Pixi (outra montagem usa as mesmas): só as de canvas saem daqui.
    this.app.destroy({ removeView: true }, { children: true });
    for (const t of Object.values(this.tex)) t.destroy(true);
  }

  // ───────────────────────────── Pincel ─────────────────────────────

  private toWorld(e: PointerEvent | WheelEvent): [number, number] {
    const r = this.app.canvas.getBoundingClientRect();
    return [(e.clientX - r.left - this.view.x) / this.view.scale.x, (e.clientY - r.top - this.view.y) / this.view.scale.y];
  }

  private bindInput() {
    const el = this.app.canvas;
    const down = (e: PointerEvent) => {
      el.setPointerCapture(e.pointerId);
      if (this.tool === "mover" || e.button === 1) {
        this.pan = { x: e.clientX, y: e.clientY, vx: this.view.x, vy: this.view.y };
        return;
      }
      const p = this.toWorld(e);
      if (this.tool === "texto") return this.onText(p[0], p[1]);
      this.stroke = { last: p, river: this.tool === "rio" ? [p] : undefined };
      this.apply(p);
    };
    const move = (e: PointerEvent) => {
      if (this.pan) {
        this.view.position.set(this.pan.vx + e.clientX - this.pan.x, this.pan.vy + e.clientY - this.pan.y);
        return;
      }
      if (!this.stroke) return;
      const p = this.toWorld(e);
      const [lx, ly] = this.stroke.last;
      const dist = Math.hypot(p[0] - lx, p[1] - ly);
      if (this.stroke.river) {
        if (dist > 8) {
          this.stroke.river.push(p);
          this.stroke.last = p;
          this.drawThings(this.stroke.river);
        }
        return;
      }
      // Pinceladas espaçadas ao longo do caminho (sem buracos quando o mouse corre).
      const step = Math.max(4, this.brush * (this.tool === "montanhas" || this.tool === "arvores" ? 0.7 : 0.25));
      for (let t = step; t <= dist; t += step) this.apply([lx + ((p[0] - lx) * t) / dist, ly + ((p[1] - ly) * t) / dist]);
      if (dist >= step) this.stroke.last = p;
    };
    const up = () => {
      this.pan = null;
      const s = this.stroke;
      this.stroke = null;
      if (!s) return;
      if (s.river && s.river.length > 1) this.rivers.push(s.river);
      if (["terra", "apagar"].includes(this.tool)) this.roughenCoast();
      this.refreshAll();
    };
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      const mx = e.clientX - r.left;
      const my = e.clientY - r.top;
      const old = this.view.scale.x;
      const z = Math.max(0.15, Math.min(4, old * Math.exp(-e.deltaY * 0.0015)));
      this.view.position.set(mx - ((mx - this.view.x) * z) / old, my - ((my - this.view.y) * z) / old);
      this.view.scale.set(z);
    };
    el.addEventListener("pointerdown", down);
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
    el.addEventListener("wheel", wheel, { passive: false });
    this.cleanup.push(() => {
      el.removeEventListener("pointerdown", down);
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", up);
      el.removeEventListener("wheel", wheel);
    });
  }

  private fit() {
    const z = Math.min(this.host.clientWidth / WORLD_W, this.host.clientHeight / WORLD_H) * 0.96;
    this.view.scale.set(z);
    this.view.position.set((this.host.clientWidth - WORLD_W * z) / 2, (this.host.clientHeight - WORLD_H * z) / 2);
  }

  /** Uma pincelada de borda macia, com pinceladinhas em volta (a costa nasce irregular, não redonda). */
  private dab(c: HTMLCanvasElement, x: number, y: number, r: number, erase: boolean, strength = 1) {
    const ctx = c.getContext("2d")!;
    ctx.globalCompositeOperation = erase ? "destination-out" : "source-over";
    const spots: Array<[number, number, number]> = [[x, y, r]];
    for (let i = 0; i < 4; i++) {
      const a = Math.random() * Math.PI * 2;
      spots.push([x + Math.cos(a) * r * 0.7, y + Math.sin(a) * r * 0.7, r * (0.25 + Math.random() * 0.3)]);
    }
    for (const [sx, sy, sr] of spots) {
      const g = ctx.createRadialGradient(sx, sy, 0, sx, sy, sr);
      g.addColorStop(0, `rgba(255,255,255,${strength})`);
      g.addColorStop(0.65, `rgba(255,255,255,${strength * 0.8})`);
      g.addColorStop(1, "rgba(255,255,255,0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(sx, sy, sr, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalCompositeOperation = "source-over";
  }

  private apply([x, y]: [number, number]) {
    const mx = (x * MW) / WORLD_W;
    const my = (y * MH) / WORLD_H;
    const mr = (this.brush * MW) / WORLD_W;
    switch (this.tool) {
      case "terra":
      case "apagar":
        this.dab(this.land, mx, my, mr, this.tool === "apagar");
        this.tex.land.source.update();
        // Enquanto pinta, a grama acompanha a terra (a praia certinha vem ao soltar).
        this.dab(this.interior, mx, my, mr * 0.85, this.tool === "apagar");
        this.tex.interior.source.update();
        break;
      case "grama":
      case "floresta":
      case "deserto":
      case "neve":
      case "rocha":
        for (const b of BIOMES) {
          if (b === this.tool) this.dab(this.biome[b], mx, my, mr, false, 0.6);
          else this.dab(this.biome[b], mx, my, mr, true, 0.6);
          this.tex[b].source.update();
        }
        break;
      case "montanhas":
      case "arvores": {
        const list = this.tool === "montanhas" ? this.mountains : this.trees;
        const n = this.tool === "montanhas" ? 1 : 3;
        for (let i = 0; i < n; i++) {
          const a = Math.random() * Math.PI * 2;
          const d = Math.random() * this.brush;
          const sx = x + Math.cos(a) * d;
          const sy = y + Math.sin(a) * d;
          const s = (this.tool === "montanhas" ? 0.8 : 0.7) + Math.random() * 0.5;
          const min = (this.tool === "montanhas" ? 26 : 12) * s;
          if (!list.some((o) => Math.hypot(o.x - sx, o.y - sy) < min)) list.push({ x: sx, y: sy, s });
        }
        this.drawThings();
        break;
      }
    }
  }

  /** A costa ganha um recorte miúdo (ruído na borda da máscara): parece desenhada, não pintada com bolinhas. */
  private roughenCoast() {
    const ctx = this.land.getContext("2d")!;
    const img = ctx.getImageData(0, 0, MW, MH);
    const n = noise2("costa");
    for (let y = 0; y < MH; y++)
      for (let x = 0; x < MW; x++) {
        const i = (y * MW + x) * 4 + 3;
        const a = img.data[i]! / 255;
        if (a <= 0.02 || a >= 0.98) continue;
        const wobble = (n(x * 0.05, y * 0.05) - 0.5) * 0.5 + (n(x * 0.2, y * 0.2) - 0.5) * 0.25;
        img.data[i] = Math.round(Math.max(0, Math.min(1, (a - 0.5 + wobble) * 3 + 0.5)) * 255);
      }
    ctx.putImageData(img, 0, 0);
  }

  // ───────────────────────────── Desenho ─────────────────────────────

  private refreshAll() {
    this.refreshCoast();
    for (const b of BIOMES) this.tex[b].source.update();
    this.drawThings();
  }

  /** Mar, praia, relevo e tinta: tudo o que sai da distância até a costa. */
  private refreshCoast() {
    const lctx = this.land.getContext("2d")!;
    const alpha = lctx.getImageData(0, 0, MW, MH).data;
    const f = field(MW, MH);
    for (let i = 0; i < f.data.length; i++) f.data[i] = alpha[i * 4 + 3]! / 255;
    const d = coastDistance(f);
    const n = noise2("mar");

    // Mar (raso perto da costa, fundo longe, espuma na borda) e tinta do pergaminho.
    const sea = this.sea.getContext("2d")!.createImageData(MW, MH);
    const ink = this.ink.getContext("2d")!.createImageData(MW, MH);
    const interior = this.interior.getContext("2d")!.createImageData(MW, MH);
    const deep = [18, 58, 88];
    const shallow = [62, 140, 160];
    for (let i = 0; i < d.length; i++) {
      const v = d[i]!;
      const x = i % MW;
      const y = (i / MW) | 0;
      const o = i * 4;
      const t = Math.min(1, Math.max(0, v / 45));
      const k = Math.pow(t, 0.6);
      const grain = (n(x * 0.02, y * 0.02) - 0.5) * 14;
      sea.data[o] = deep[0]! * k + shallow[0]! * (1 - k) + grain;
      sea.data[o + 1] = deep[1]! * k + shallow[1]! * (1 - k) + grain;
      sea.data[o + 2] = deep[2]! * k + shallow[2]! * (1 - k) + grain;
      sea.data[o + 3] = 255;
      if (v > 0 && v < 3) {
        const foam = (1 - v / 3) * 0.7;
        for (const [c, to] of [
          [0, 235],
          [1, 245],
          [2, 245],
        ] as const)
          sea.data[o + c] = sea.data[o + c]! + (to - sea.data[o + c]!) * foam;
      }
      // Grama começa um pouco para dentro: sobra uma faixa de praia.
      interior.data[o] = interior.data[o + 1] = interior.data[o + 2] = 255;
      interior.data[o + 3] = Math.round(Math.max(0, Math.min(1, (-v - 2.5) / 2.5)) * 255);
      // Tinta: a linha da costa e quatro ondas em volta, cada vez mais fracas.
      let a = Math.max(0, Math.min(1, 1.4 - Math.abs(v)));
      if (v > 1.5)
        for (let r = 1; r <= 4; r++) {
          const c = r * 6.5 + 1;
          a = Math.max(a, Math.max(0, 1 - Math.abs(v - c) / 0.7) * (0.75 - r * 0.15));
        }
      ink.data[o] = 58;
      ink.data[o + 1] = 42;
      ink.data[o + 2] = 26;
      ink.data[o + 3] = Math.round(a * 230);
    }
    this.sea.getContext("2d")!.putImageData(sea, 0, 0);
    this.ink.getContext("2d")!.putImageData(ink, 0, 0);
    this.interior.getContext("2d")!.putImageData(interior, 0, 0);

    // Relevo: altura = quão para dentro + rocha e neve; luz vindo do noroeste.
    const sw = MW / 2;
    const sh = MH / 2;
    const sample = (c: HTMLCanvasElement) => {
      const small = canvas(sw, sh);
      const sctx = small.getContext("2d")!;
      sctx.drawImage(c, 0, 0, sw, sh);
      return sctx.getImageData(0, 0, sw, sh).data;
    };
    const rock = sample(this.biome.rocha);
    const snow = sample(this.biome.neve);
    const hgt = new Float32Array(sw * sh);
    for (let y = 0; y < sh; y++)
      for (let x = 0; x < sw; x++) {
        const inland = Math.max(0, -d[y * 2 * MW + x * 2]!);
        const j = (y * sw + x) * 4 + 3;
        hgt[y * sw + x] = Math.min(1, inland / 60) * 0.5 + (rock[j]! / 255) * 0.9 + (snow[j]! / 255) * 0.4 + n(x * 0.08, y * 0.08) * 0.12;
      }
    const shade = this.shade.getContext("2d")!.createImageData(sw, sh);
    for (let y = 0; y < sh; y++)
      for (let x = 0; x < sw; x++) {
        const i = y * sw + x;
        const dx = (hgt[Math.min(sw - 1, x + 1) + y * sw]! - hgt[Math.max(0, x - 1) + y * sw]!) * 6;
        const dy = (hgt[x + Math.min(sh - 1, y + 1) * sw]! - hgt[x + Math.max(0, y - 1) * sw]!) * 6;
        // Normal (−dx, −dy, 1) contra a luz (−1, −1, 1): encostas viradas para o sudeste escurecem.
        const lambert = (dx + dy + 1) / Math.sqrt((dx * dx + dy * dy + 1) * 3);
        const v = Math.round(255 * Math.max(0.55, Math.min(1, 0.45 + lambert * 0.75)));
        shade.data[i * 4] = shade.data[i * 4 + 1] = shade.data[i * 4 + 2] = v;
        shade.data[i * 4 + 3] = 255;
      }
    this.shade.getContext("2d")!.putImageData(shade, 0, 0);
    for (const k of ["land", "interior", "sea", "ink", "shade"] as const) this.tex[k].source.update();
  }

  /** Rios, montanhas, árvores, rosa dos ventos e nomes, nos dois estilos. `draft`: o rio sendo desenhado. */
  private drawThings(draft?: Array<[number, number]>) {
    for (const style of ["colorido", "pergaminho"] as const) {
      const set = this.things[style];
      const ink = style === "pergaminho";
      set.rivers.clear();
      for (const raw of draft ? [...this.rivers, draft] : this.rivers) {
        const r = this.meander(raw);
        // Em seis pedaços contínuos, cada um mais largo (o rio engrossa até o mar), sem emendas tracejadas.
        const parts = 6;
        for (const inner of ink ? [false] : [false, true]) {
          for (let k = 0; k < parts; k++) {
            const from = Math.floor((k * (r.length - 1)) / parts);
            const to = Math.floor(((k + 1) * (r.length - 1)) / parts);
            if (to <= from) continue;
            const w = 1.6 + ((k + 1) / parts) * 3.4;
            set.rivers.moveTo(r[from]![0], r[from]![1]);
            for (let i = from + 1; i <= to; i++) set.rivers.lineTo(r[i]![0], r[i]![1]);
            set.rivers.stroke(
              ink
                ? { width: w * 0.55, color: INK, cap: "round", join: "round" }
                : inner
                  ? { width: w * 0.45, color: 0x6fb3d9, cap: "round", join: "round" }
                  : { width: w, color: 0x2f6f9a, cap: "round", join: "round" },
            );
          }
        }
      }
      const g = set.stamps;
      g.clear();
      const all = [...this.trees.map((t) => ({ ...t, k: "t" as const })), ...this.mountains.map((m) => ({ ...m, k: "m" as const }))].sort((a, b) => a.y - b.y);
      for (const o of all) (o.k === "m" ? this.mountain : this.tree).call(this, g, o, ink);
      this.compass(set.compass, ink);
      set.labels.removeChildren().forEach((c) => c.destroy());
      for (const l of this.labels) {
        const t = new this.P.Text({
          text: ink ? l.text : l.text.toUpperCase(),
          style: ink
            ? { fontFamily: this.fonts.pergaminho, fontSize: l.size, fill: INK, fontStyle: "italic", letterSpacing: 1 }
            : { fontFamily: this.fonts.colorido, fontSize: l.size * 0.8, fontWeight: "700", fill: 0xf6efe0, letterSpacing: 4, stroke: { color: 0x2a2318, width: 5 } },
        });
        t.anchor.set(0.5);
        t.position.set(l.x, l.y);
        set.labels.addChild(t);
      }
    }
  }

  private readonly riverNoise = noise2("rio");

  /** O rio serpenteia: cada trecho vira vários, deslocados para os lados por um ruído suave (contínuo entre trechos). */
  private meander(r: Array<[number, number]>): Array<[number, number]> {
    const out: Array<[number, number]> = r.length ? [r[0]!] : [];
    for (let i = 1; i < r.length; i++) {
      const [ax, ay] = r[i - 1]!;
      const [bx, by] = r[i]!;
      const len = Math.hypot(bx - ax, by - ay) || 1;
      const steps = Math.max(1, Math.round(len / 6));
      const nx = -(by - ay) / len;
      const ny = (bx - ax) / len;
      for (let k = 1; k <= steps; k++) {
        const t = k / steps;
        const x = ax + (bx - ax) * t;
        const y = ay + (by - ay) * t;
        const off = (this.riverNoise(x * 0.018, y * 0.018) - 0.5) * 2 * 10;
        out.push([x + nx * off, y + ny * off]);
      }
    }
    return out;
  }

  private mountain(g: PIXI.Graphics, m: Stamp, ink: boolean) {
    const w = 34 * m.s;
    const h = 30 * m.s;
    const { x, y } = m;
    if (ink) {
      g.poly([x - w / 2, y, x, y - h, x + w / 2, y], false).stroke({ width: 1.6, color: INK, join: "round" });
      // Sombra em hachura do lado direito.
      for (let i = 1; i <= 4; i++) {
        const t = i / 5;
        g.moveTo(x + (w / 2) * t * 0.9, y - h * (1 - t)).lineTo(x + (w / 2) * t * 0.9 - w * 0.08, y - 1);
      }
      g.stroke({ width: 0.9, color: INK, alpha: 0.8 });
      return;
    }
    g.ellipse(x + w * 0.12, y + 2, w * 0.55, h * 0.12).fill({ color: 0x000000, alpha: 0.18 });
    g.poly([x - w / 2, y, x, y - h, x, y]).fill({ color: 0xa89a84 });
    g.poly([x, y - h, x + w / 2, y, x, y]).fill({ color: 0x6b5e4d });
    g.poly([x - w * 0.16, y - h * 0.68, x, y - h, x + w * 0.16, y - h * 0.68, x + w * 0.05, y - h * 0.62, x - w * 0.04, y - h * 0.7]).fill({ color: 0xf3f0e8 });
  }

  private tree(g: PIXI.Graphics, t: Stamp, ink: boolean) {
    const r = 6 * t.s;
    const { x, y } = t;
    if (ink) {
      g.circle(x, y - r, r).stroke({ width: 1.1, color: INK });
      g.moveTo(x, y).lineTo(x, y + r * 0.6).stroke({ width: 1.1, color: INK });
      return;
    }
    g.ellipse(x + r * 0.4, y + r * 0.9, r * 1.4, r * 0.45).fill({ color: 0x000000, alpha: 0.2 });
    g.circle(x - r * 0.7, y, r).fill({ color: 0x24461f });
    g.circle(x + r * 0.7, y, r).fill({ color: 0x2a5224 });
    g.circle(x, y - r * 0.6, r * 1.05).fill({ color: 0x31602b });
    g.circle(x - r * 0.3, y - r * 0.9, r * 0.45).fill({ color: 0x4f8a3e, alpha: 0.8 });
  }

  /** Rosa dos ventos no canto de baixo à esquerda. */
  private compass(g: PIXI.Graphics, ink: boolean) {
    g.clear();
    const cx = 150;
    const cy = WORLD_H - 150;
    const R = 80;
    const light = ink ? 0xe8d6ab : 0xf3ead6;
    const dark = ink ? INK : 0x8a6a2e;
    g.circle(cx, cy, R * 0.75).stroke({ width: 2, color: dark, alpha: 0.8 });
    g.circle(cx, cy, R * 0.68).stroke({ width: 1, color: dark, alpha: 0.6 });
    for (let k = 0; k < 8; k++) {
      const a = (k * Math.PI) / 4 - Math.PI / 2;
      const len = k % 2 ? R * 0.55 : R;
      const side = k % 2 ? R * 0.1 : R * 0.16;
      const tip = [cx + Math.cos(a) * len, cy + Math.sin(a) * len];
      const l = [cx + Math.cos(a - Math.PI / 2) * side, cy + Math.sin(a - Math.PI / 2) * side];
      const r = [cx + Math.cos(a + Math.PI / 2) * side, cy + Math.sin(a + Math.PI / 2) * side];
      g.poly([cx, cy, tip[0]!, tip[1]!, l[0]!, l[1]!]).fill({ color: light }).stroke({ width: 1.2, color: dark });
      g.poly([cx, cy, tip[0]!, tip[1]!, r[0]!, r[1]!]).fill({ color: dark }).stroke({ width: 1.2, color: dark });
    }
  }

  /** Papel do pergaminho, gerado por código: base creme, manchas suaves, grão e bordas mais escuras. */
  private paper() {
    const w = MW / 2;
    const h = MH / 2;
    const c = canvas(w, h);
    const ctx = c.getContext("2d")!;
    const img = ctx.createImageData(w, h);
    const n = noise2("papel");
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const o = (y * w + x) * 4;
        const stain = n(x * 0.012, y * 0.012) * 0.6 + n(x * 0.05, y * 0.05) * 0.3 + n(x * 0.3, y * 0.3) * 0.1;
        const ex = Math.min(x, w - x) / w;
        const ey = Math.min(y, h - y) / h;
        const edge = Math.min(1, Math.min(ex, ey) * 6);
        const k = 0.78 + stain * 0.22 - (1 - edge) * 0.25;
        img.data[o] = 236 * k;
        img.data[o + 1] = 216 * k;
        img.data[o + 2] = 170 * k;
        img.data[o + 3] = 255;
      }
    ctx.putImageData(img, 0, 0);
    return c;
  }
}
