"use client";

// Dados 3D (biblioteca @3d-dice/dice-box-threejs, MIT; texturas e sons dela servidos em /dice/).
// O estilo é separado em partes que se combinam: fonte dos números, cor (do personagem ou livre), material,
// textura, símbolo no maior número, efeitos de crítico e som. Fonte e rótulos ficam nos "moldes" de cada tipo de
// dado, que a biblioteca guarda num cache global; por isso são trocados logo antes de cada rolagem (que cria os
// dados na hora) e voltam ao normal depois.
import { readableOn } from "@fellowship/ui";
import { bebas, cinzel, creepster, fell, metamorphous, orbitron, pirata, pixel, spaceMono, terminalFont, uncial } from "@/lib/fonts";

export type DiceFont = "classica" | "terminal" | "serifa" | "cinzel" | "fell" | "uncial" | "pirata" | "metamorphous" | "pixel" | "orbitron" | "mono" | "bebas" | "creepster";

/** Ajuste dos números na face: deslocamento (em % da face) e tamanho. */
export interface DiceAdjust {
  x: number;
  y: number;
  escala: number;
}
export const NO_ADJUST: DiceAdjust = { x: 0, y: 0, escala: 1 };
export type DiceMaterial = "plastico" | "metal" | "vidro" | "madeira";

export interface DicePrefs {
  fonte: DiceFont;
  /** Números normais ou desenhados em ASCII (sete segmentos). */
  numerais: "normal" | "ascii";
  /** Centraliza sozinho: mede o número na fonte escolhida e o põe no meio da face, na altura dos da Arial. */
  auto: boolean;
  /** Ajuste fino por fonte ("terminal") e por fonte e dado ("terminal:d20"); o do dado soma ao da fonte. */
  ajustes: Record<string, DiceAdjust>;
  /** Mantém o número dentro da face (encolhe o que passaria da borda). */
  dentro: boolean;
  /** Contorno dos números: nenhum, automático (contrasta com o número) ou uma cor. */
  contorno: "nenhum" | "auto" | string;
  /** Cor do dado; nulo = a cor de quem rolou (personagem ou pessoa). */
  cor: string | null;
  /** Cor dos números; nulo = automática (clara ou escura, conforme o dado). */
  numeros: string | null;
  material: DiceMaterial;
  /** Textura da biblioteca ("none" = lisa). */
  textura: string;
  /** Símbolo no lugar do maior número (o 20 do d20, o 6 do d6…); vazio = número. Aceita emoji (vira silhueta). */
  simbolo: string;
  /** Símbolo no lugar do 1. */
  simboloMin: string;
  /** Imagem (data URL, quadrada, até 128 px) no lugar do maior número e do 1; tem preferência sobre o símbolo. */
  imagemMax: string | null;
  imagemMin: string | null;
  /** Pinta as imagens na cor dos números (silhueta) em vez das cores originais. */
  imagemCor: boolean;
  /** Brilho no 20 natural e rachadura no 1 natural. */
  criticos: boolean;
  som: boolean;
  /** 0 a 100. */
  volume: number;
  /** Estilo próprio de um tipo de dado (o d20 dourado e o resto azul): o que estiver aqui vale só para ele. */
  porDado: Partial<Record<string, DieStyle>>;
}

export interface DieStyle {
  cor?: string | null;
  numeros?: string | null;
  material?: DiceMaterial;
  textura?: string;
}

export const DEFAULT_DICE: DicePrefs = {
  fonte: "classica",
  numerais: "normal",
  auto: true,
  ajustes: {},
  dentro: true,
  contorno: "nenhum",
  cor: null,
  numeros: null,
  material: "plastico",
  textura: "none",
  simbolo: "",
  simboloMin: "",
  imagemMax: null,
  imagemMin: null,
  imagemCor: false,
  criticos: true,
  som: false,
  volume: 60,
  porDado: {},
};

export const DICE_FONTS: Array<{ id: DiceFont; nome: string; estilo: string; family: () => string }> = [
  { id: "classica", nome: "Clássica", estilo: "Arial", family: () => "Arial, Helvetica, sans-serif" },
  { id: "terminal", nome: "Terminal", estilo: "Pixel de terminal", family: () => terminalFont.style.fontFamily },
  { id: "serifa", nome: "Livro", estilo: "Serifa de livro", family: () => "Georgia, 'Times New Roman', serif" },
  { id: "cinzel", nome: "Romana", estilo: "Letras de pedra", family: () => cinzel.style.fontFamily },
  { id: "fell", nome: "Antiga", estilo: "Tipografia de 1700", family: () => fell.style.fontFamily },
  { id: "uncial", nome: "Celta", estilo: "Manuscrito celta", family: () => uncial.style.fontFamily },
  { id: "pirata", nome: "Gótica", estilo: "Blackletter", family: () => pirata.style.fontFamily },
  { id: "metamorphous", nome: "Arcana", estilo: "Fantasia", family: () => metamorphous.style.fontFamily },
  { id: "pixel", nome: "Arcade", estilo: "8 bits", family: () => pixel.style.fontFamily },
  { id: "orbitron", nome: "Futurista", estilo: "Ficção científica", family: () => orbitron.style.fontFamily },
  { id: "mono", nome: "Máquina", estilo: "Máquina de escrever", family: () => spaceMono.style.fontFamily },
  { id: "bebas", nome: "Cartaz", estilo: "Condensada", family: () => bebas.style.fontFamily },
  { id: "creepster", nome: "Terror", estilo: "Pingando", family: () => creepster.style.fontFamily },
];
export const diceFont = (id: string) => DICE_FONTS.find((f) => f.id === id) ?? DICE_FONTS[0]!;

export const DICE_MATERIALS: Array<{ id: DiceMaterial; nome: string; lib: string }> = [
  { id: "plastico", nome: "Plástico", lib: "plastic" },
  { id: "metal", nome: "Metal", lib: "metal" },
  { id: "vidro", nome: "Vidro", lib: "glass" },
  { id: "madeira", nome: "Madeira", lib: "wood" },
];

/** Texturas da biblioteca que fazem sentido sozinhas (as outras são temas de outros jogos). */
export const DICE_TEXTURES: Array<{ id: string; nome: string; file?: string }> = [
  { id: "none", nome: "Lisa" },
  { id: "marble", nome: "Mármore", file: "marble" },
  { id: "wood", nome: "Madeira", file: "wood" },
  { id: "paper", nome: "Papel", file: "paper" },
  { id: "metal", nome: "Metal escovado", file: "metal" },
  { id: "speckles", nome: "Granito", file: "speckles" },
  { id: "cloudy_2", nome: "Nuvens", file: "cloudy.alt" },
  { id: "water", nome: "Água", file: "water" },
  { id: "ice", nome: "Gelo", file: "ice" },
  { id: "fire", nome: "Fogo", file: "fire" },
  { id: "stars", nome: "Estrelas", file: "stars" },
  { id: "astral", nome: "Astral", file: "astral" },
  { id: "glitter", nome: "Purpurina", file: "glitter" },
  { id: "stainedglass", nome: "Vitral", file: "stainedglass" },
  { id: "dragon", nome: "Escamas de dragão", file: "dragon" },
  { id: "skulls", nome: "Caveiras", file: "skulls" },
];

export const DICE_SYMBOLS = ["", "⚓", "☠", "★", "♛", "✦", "☾", "☀", "♥", "⚔", "✠", "◆", "☘", "⚜", "♞", "✿", "☯", "⌘"];

/** Combinações prontas (sagas e estilos). Escolher uma preenche as partes; dá para mexer depois. */
export const DICE_PRESETS: Array<{ id: string; nome: string; descricao: string; saga?: string; prefs: Partial<DicePrefs> }> = [
  {
    id: "sino",
    nome: "Sino de Vel",
    saga: "O Sino de Vel",
    descricao: "Bronze, números de terminal e uma âncora no lugar do maior número.",
    prefs: { fonte: "terminal", cor: "#a8762f", numeros: "#fff1c9", material: "metal", textura: "none", simbolo: "⚓" },
  },
  {
    id: "fosforo",
    nome: "Fósforo",
    descricao: "Tela de terminal antiga: dado preto e o número aceso em verde.",
    prefs: { fonte: "terminal", numerais: "normal", cor: "#0d0f0c", numeros: "#7fd18b", material: "plastico", textura: "none", simbolo: "" },
  },
  {
    id: "pergaminho",
    nome: "Pergaminho",
    descricao: "Papel claro com tinta marrom, para fantasia medieval.",
    prefs: { fonte: "classica", cor: "#efe3c8", numeros: "#4a3218", material: "madeira", textura: "paper", simbolo: "" },
  },
  {
    id: "marmore",
    nome: "Mármore",
    descricao: "Pedra branca com veios e números escuros.",
    prefs: { fonte: "classica", cor: "#e8e6e1", numeros: "#2a2a2e", material: "plastico", textura: "marble", simbolo: "" },
  },
  { id: "vidro", nome: "Vidro", descricao: "Translúcido, com reflexo de luz.", prefs: { fonte: "classica", cor: null, numeros: "#ffffff", material: "vidro", textura: "none", simbolo: "" } },
  {
    id: "dragao",
    nome: "Dragão",
    descricao: "Escamas em metal, para os dias de chefe.",
    prefs: { fonte: "classica", cor: "#2f6b3a", numeros: "#f2e28b", material: "metal", textura: "dragon", simbolo: "☠" },
  },
];

const KEY = "fellowship:dados";
/** Lê as preferências (chave do usePref("dados")). Aceita o formato antigo, que era só o nome do estilo. */
export function parseDicePrefs(raw: string | null): DicePrefs {
  if (!raw) return DEFAULT_DICE;
  if (raw === "terminal") return { ...DEFAULT_DICE, fonte: "terminal" };
  if (!raw.startsWith("{")) return DEFAULT_DICE;
  try {
    const v = { ...DEFAULT_DICE, ...(JSON.parse(raw) as Partial<DicePrefs> & { fonte?: string }) };
    // Formato antigo: "ascii" era uma fonte.
    if ((v.fonte as string) === "ascii") return { ...v, fonte: "terminal", numerais: "ascii" };
    if (!DICE_FONTS.some((f) => f.id === v.fonte)) v.fonte = "classica";
    return v;
  } catch {
    return DEFAULT_DICE;
  }
}
/** Chave do estilo de uma campanha (sobrepõe o estilo geral só nela). */
export const campaignDiceKey = (campaignId: string) => `dados:campanha:${campaignId}`;

/** Estilo de dados: o desta campanha, se a pessoa fez um; senão, o geral. */
export function loadDicePrefs(campaignId?: string): DicePrefs {
  try {
    const own = campaignId ? localStorage.getItem(`fellowship:${campaignDiceKey(campaignId)}`) : null;
    return parseDicePrefs(own ?? localStorage.getItem(KEY));
  } catch {
    return DEFAULT_DICE;
  }
}

/** Estilo efetivo de um tipo de dado (o geral com o que foi mudado só para ele). */
export function prefsForDie(prefs: DicePrefs, die: string): DicePrefs {
  const own = prefs.porDado?.[die];
  if (!own) return prefs;
  const set = Object.fromEntries(Object.entries(own).filter(([, v]) => v !== undefined));
  return { ...prefs, ...set };
}

const COLOR_FIELDS = ["colordata", "label_color", "dice_color", "label_outline", "dice_texture", "dice_material", "edge_color", "dice_color_rand", "label_color_rand", "label_outline_rand", "dice_texture_rand", "dice_material_rand", "edge_color_rand"];

/** Faz a biblioteca usar a cor e o material de um tipo de dado na hora de criar o material daquele dado. */
function patchMaterials(f: NonNullable<DiceBoxLike["DiceFactory"]>) {
  const any = f as unknown as Record<string, unknown> & { createMaterials?: (...a: unknown[]) => unknown; applyColorSet?: (c: unknown) => void; setMaterialInfo?: () => void; __colorsetFor?: (t: string) => unknown; __mpatched?: boolean };
  if (any.__mpatched || !any.createMaterials) return;
  const original = any.createMaterials.bind(f);
  any.createMaterials = (...args: unknown[]) => {
    const die = args[0] as { type?: string } | undefined;
    const cs = any.__colorsetFor?.(die?.type ?? "");
    if (!cs || !any.applyColorSet) return original(...args);
    const saved = Object.fromEntries(COLOR_FIELDS.map((k) => [k, any[k]]));
    any.applyColorSet(cs);
    any.setMaterialInfo?.();
    try {
      return original(...args);
    } finally {
      Object.assign(any, saved);
    }
  };
  any.__mpatched = true;
}

/**
 * Rola uma notação da biblioteca ("1d20+2d6@17,3,4") com o estilo. Tipos de dado com estilo próprio (porDado) ganham a
 * sua cor, material e textura no mesmo lançamento. `append`: soma aos dados que já estão na mesa.
 */
export async function rollStyled(b: DiceBoxLike, prefs: DicePrefs, color: string | undefined, notation: string, append = false, relabel: Relabel = {}): Promise<unknown> {
  const { before, after } = await prepareDice(b, prefs, color, relabel);
  const f = b.DiceFactory as (NonNullable<DiceBoxLike["DiceFactory"]> & { __colorsetFor?: (t: string) => unknown }) | undefined;
  const colors = (b as unknown as { DiceColors?: { makeColorSet: (c: Record<string, unknown>) => Promise<unknown> } }).DiceColors;
  if (f && colors) {
    patchMaterials(f);
    const sets: Record<string, unknown> = {};
    for (const [die, own] of Object.entries(prefs.porDado ?? {})) {
      if (!own) continue;
      const p = prefsForDie(prefs, die);
      const background = p.cor ?? color ?? "#7a1e2b";
      const foreground = p.numeros ?? readableOn(background);
      const material = DICE_MATERIALS.find((m) => m.id === p.material)?.lib ?? "plastic";
      const outline = outlineColor(p, background, foreground);
      sets[die] = await colors.makeColorSet({ name: `s-${die}-${background}-${foreground}-${outline}-${material}-${p.textura}`, foreground, background, outline, texture: p.textura, material });
    }
    f.__colorsetFor = (t: string) => sets[t];
  }
  before();
  const run = append ? b.add(notation) : b.roll(notation);
  after();
  return run;
}

// ASCII: sete segmentos em três linhas (fonte monoespaçada).
const SEG: Record<string, [string, string, string]> = {
  "0": [" _ ", "| |", "|_|"],
  "1": ["   ", "  |", "  |"],
  "2": [" _ ", " _|", "|_ "],
  "3": [" _ ", " _|", " _|"],
  "4": ["   ", "|_|", "  |"],
  "5": [" _ ", "|_ ", " _|"],
  "6": [" _ ", "|_ ", "|_|"],
  "7": [" _ ", "  |", "  |"],
  "8": [" _ ", "|_|", "|_|"],
  "9": [" _ ", "|_|", " _|"],
};
export function asciiNumber(label: string) {
  if (!/^\d+$/.test(label)) return label;
  return [0, 1, 2].map((row) => [...label].map((d) => SEG[d]![row]).join("")).join("\n");
}

export interface DiceBoxLike {
  initialize: () => Promise<void>;
  roll: (notation: string) => Promise<unknown>;
  add: (notation: string) => Promise<unknown>;
  clearDice: () => void;
  updateConfig: (config: Record<string, unknown>) => Promise<void> | void;
  renderer?: unknown;
  scene?: { environment: unknown };
  diceList?: Array<{ material?: Array<{ opacity: number; transparent: boolean; needsUpdate: boolean; envMapIntensity?: number }> }>;
  DiceFactory?: {
    get: (type: string) => { font: string; labels: unknown[]; shape: string };
    materials_cache: Record<string, unknown>;
    createTextMaterial?: (...args: unknown[]) => unknown;
    __adjustFor?: ((die: string) => LabelAdjust) | null;
    __patched?: boolean;
  };
}

/** Cria a mesa de dados num elemento (por seletor CSS). A biblioteca só baixa na primeira vez. */
export async function createDiceBox(selector: string, opts: { scale?: number } = {}): Promise<DiceBoxLike> {
  const mod = await import("@3d-dice/dice-box-threejs");
  const DiceBox = (mod as unknown as { default: new (selector: string, config: Record<string, unknown>) => DiceBoxLike }).default;
  const b = new DiceBox(selector, {
    assetPath: "/dice/",
    sounds: false,
    volume: 60,
    shadows: true,
    theme_material: "plastic",
    theme_customColorset: { name: "fellowship", foreground: "#f5efe6", background: "#7a1e2b", outline: "#1a0d10", texture: "none", material: "plastic" },
    light_intensity: 0.9,
    gravity_multiplier: 400,
    baseScale: opts.scale ?? 90,
    strength: 1.2,
  });
  await b.initialize();
  return b;
}

// Reflexo (para vidro e metal): um "estúdio" de luz gerado pelo three.js, sem imagem para baixar.
const envs = new WeakMap<object, unknown>();
async function ensureEnvironment(b: DiceBoxLike) {
  if (!b.renderer || !b.scene || envs.has(b)) return;
  const [{ PMREMGenerator }, { RoomEnvironment }] = await Promise.all([import("three"), import("three/examples/jsm/environments/RoomEnvironment.js")]);
  const pmrem = new PMREMGenerator(b.renderer as ConstructorParameters<typeof PMREMGenerator>[0]);
  const tex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  envs.set(b, tex);
  b.scene.environment = tex;
}

// --- Posição dos números ------------------------------------------------------------------------------------------
// A biblioteca desenha cada número num canvas (fillText) com tamanho e linha de base pensados para a Arial. Em outras
// fontes o número sai maior, menor ou fora do centro. Durante o desenho das faces trocamos fillText/strokeText por uma
// versão que mede o número na fonte e o reposiciona: mesma altura dos números da Arial, centro no centro da face
// (no automático), mais o ajuste fino da pessoa.

export interface LabelAdjust extends DiceAdjust {
  auto: boolean;
  dentro: boolean;
  /** Formato da face (d4, d6, d8, d10, d12, d20): quanto cabe nela. */
  shape?: string;
}

export const DIE_TYPES = ["d4", "d6", "d8", "d10", "d12", "d20"] as const;
export type DieType = (typeof DIE_TYPES)[number];
// Área útil de cada face (largura e altura, em fração da textura), para "manter dentro da face".
const FIT: Record<string, [number, number]> = { d4: [0.26, 0.22], d6: [0.62, 0.56], d8: [0.4, 0.34], d10: [0.36, 0.36], d12: [0.5, 0.44], d20: [0.4, 0.33], d100: [0.42, 0.36] };
const EMOJI = /\p{Extended_Pictographic}/u;

// fillText original enquanto o desenho das faces está interceptado (a silhueta do emoji usa o de verdade).
let rawFill: CanvasRenderingContext2D["fillText"] | null = null;

/** Emoji como silhueta na cor do número (emoji colorido some no dado e ignora a cor do texto). */
function drawTinted(ctx: CanvasRenderingContext2D, text: string, x: number, y: number) {
  const fill = rawFill ?? CanvasRenderingContext2D.prototype.fillText;
  const off = document.createElement("canvas");
  const o = off.getContext("2d")!;
  o.font = ctx.font;
  o.textAlign = "left";
  o.textBaseline = "alphabetic";
  const m = o.measureText(text);
  const w = Math.ceil(m.actualBoundingBoxLeft + m.actualBoundingBoxRight) + 4;
  const h = Math.ceil(m.actualBoundingBoxAscent + m.actualBoundingBoxDescent) + 4;
  if (w <= 4 || h <= 4) return;
  off.width = w;
  off.height = h;
  o.font = ctx.font;
  o.textAlign = "left";
  o.textBaseline = "alphabetic";
  fill.call(o, text, m.actualBoundingBoxLeft + 2, m.actualBoundingBoxAscent + 2);
  o.globalCompositeOperation = "source-in";
  o.fillStyle = ctx.fillStyle;
  o.fillRect(0, 0, w, h);
  // Onde o contexto original poria o emoji (alinhamento e linha de base dele).
  const base = ctx.measureText(text);
  ctx.drawImage(off, x - base.actualBoundingBoxLeft - 2, y - base.actualBoundingBoxAscent - 2);
}
const ARIAL_DIGIT = 0.716; // altura dos algarismos da Arial, em relação ao tamanho da fonte
const fontPx = (font: string) => {
  const m = /([\d.]+)(pt|px)/.exec(font);
  if (!m) return 16;
  return m[2] === "pt" ? Number(m[1]) * (96 / 72) : Number(m[1]);
};
const lastPos = new WeakMap<CanvasRenderingContext2D, { x0: number; y0: number }>();
const lastScale = new WeakMap<CanvasRenderingContext2D, number>();

/** Desenha um rótulo como a biblioteca faria, mas centralizado e ajustado. `draw` é o fillText/strokeText original. */
export function drawLabel(ctx: CanvasRenderingContext2D, raw: unknown, x: number, y: number, adj: LabelAdjust, draw: (t: string, x: number, y: number) => void, mode: "fill" | "stroke" = "fill") {
  const text = String(raw);
  const emoji = EMOJI.test(text);
  if (emoji && mode === "stroke") return; // silhueta não leva contorno
  const paint = emoji ? (t: string, xx: number, yy: number) => drawTinted(ctx, t, xx, yy) : draw;
  const px = fontPx(ctx.font);
  const face = ctx.canvas.width || px * 3;
  // A biblioteca usa textBaseline "middle": o meio de um algarismo da Arial fica praticamente em y.
  const cy = y - 0.012 * px;
  const multi = text.includes("\n");
  // O pontinho do 6 e do 9 ("  .") acompanha o número desenhado logo antes.
  if (/^\s+\.$/.test(text)) {
    const last = lastPos.get(ctx);
    if (last) {
      ctx.save();
      ctx.translate(x + (adj.x / 100) * face, cy + (adj.y / 100) * face);
      ctx.scale(adj.escala * (lastScale.get(ctx) ?? 1), adj.escala * (lastScale.get(ctx) ?? 1));
      paint(text, last.x0, last.y0);
      ctx.restore();
      return;
    }
  }
  let k = adj.escala;
  let x0 = 0;
  let y0 = y - cy;
  if (adj.auto && !multi && text.trim()) {
    const ref = ctx.measureText("8");
    const h8 = ref.actualBoundingBoxAscent + ref.actualBoundingBoxDescent;
    const norm = h8 > 0 ? Math.min(2.2, Math.max(0.45, (ARIAL_DIGIT * px) / h8)) : 1;
    k *= norm;
    const m = ctx.measureText(text);
    x0 = -(m.actualBoundingBoxRight - m.actualBoundingBoxLeft) / 2;
    y0 = (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2;
  }
  // Manter dentro da face: encolhe o que passaria da área útil desta face (largura e altura).
  if (adj.dentro && !multi && text.trim()) {
    const m = ctx.measureText(text);
    const [fw, fh] = FIT[adj.shape ?? "d6"] ?? FIT.d6!;
    const width = (m.actualBoundingBoxRight + m.actualBoundingBoxLeft) * k;
    const height = (m.actualBoundingBoxAscent + m.actualBoundingBoxDescent) * k;
    const fit = Math.min(1, (face * fw) / Math.max(1, width), (face * fh) / Math.max(1, height));
    k *= fit;
  }
  lastPos.set(ctx, { x0, y0 });
  lastScale.set(ctx, k / adj.escala);
  ctx.save();
  ctx.translate(x + (adj.x / 100) * face, cy + (adj.y / 100) * face);
  ctx.scale(k, k);
  paint(text, x0, y0);
  ctx.restore();
}
/** Envolve o desenho das faces da biblioteca (uma vez por mesa) para passar por drawLabel. */
function patchFactory(f: NonNullable<DiceBoxLike["DiceFactory"]>) {
  if (f.__patched || !f.createTextMaterial) return;
  const original = f.createTextMaterial.bind(f);
  f.createTextMaterial = (...args: unknown[]) => {
    const die = args[0] as { shape?: string; type?: string } | undefined;
    const adj = f.__adjustFor?.(die?.type ?? die?.shape ?? "d6");
    if (!adj) return original(...args);
    const proto = CanvasRenderingContext2D.prototype;
    const fill = proto.fillText;
    const stroke = proto.strokeText;
    rawFill = fill;
    proto.fillText = function (this: CanvasRenderingContext2D, t: string, x: number, y: number) {
      drawLabel(this, t, x, y, adj, (tt, xx, yy) => fill.call(this, tt, xx, yy));
    };
    proto.strokeText = function (this: CanvasRenderingContext2D, t: string, x: number, y: number) {
      drawLabel(this, t, x, y, adj, (tt, xx, yy) => stroke.call(this, tt, xx, yy), "stroke");
    };
    try {
      return original(...args);
    } finally {
      proto.fillText = fill;
      proto.strokeText = stroke;
      rawFill = null;
    }
  };
  f.__patched = true;
}

/** Ajuste de um dado na fonte escolhida: o da fonte mais o do dado (o automático não vale para ASCII, de várias linhas). */
export function labelAdjust(prefs: DicePrefs, die = "d6"): LabelAdjust {
  const font = { ...NO_ADJUST, ...prefs.ajustes[prefs.fonte] };
  const own = { ...NO_ADJUST, ...prefs.ajustes[`${prefs.fonte}:${die}`] };
  return { x: font.x + own.x, y: font.y + own.y, escala: font.escala * own.escala, auto: prefs.auto && prefs.numerais !== "ascii", dentro: prefs.dentro, shape: die };
}

/** Cor do contorno dos números (igual ao fundo = sem contorno, a biblioteca pula). */
export function outlineColor(prefs: DicePrefs, background: string, foreground: string) {
  if (prefs.contorno === "nenhum") return background;
  if (prefs.contorno === "auto") return readableOn(foreground);
  return prefs.contorno;
}

/** Carrega a fonte antes de desenhar (o canvas não espera a fonte chegar). */
export async function loadDiceFont(id: DiceFont) {
  const family = diceFont(id).family();
  try {
    await document.fonts.load(`40pt ${family}`, "0123456789");
  } catch {
    // sem a API de fontes: desenha com o que tiver
  }
  return family;
}

// --- Imagens nas faces ---------------------------------------------------------------------------------------------
// A biblioteca aceita uma imagem no lugar do rótulo e a estica na face inteira. Montamos antes uma imagem do tamanho
// da face com o ícone no meio (do tamanho de um número) e, se pedido, pintado na cor dos números.
const FACE_IMG = 256;
const ICON_AT: Record<string, { size: number; y: number }> = {
  d4: { size: 0.22, y: 0.32 },
  d6: { size: 0.5, y: 0.5 },
  d8: { size: 0.34, y: 0.58 },
  d10: { size: 0.32, y: 0.6 },
  d12: { size: 0.4, y: 0.54 },
  d20: { size: 0.34, y: 0.58 },
  d100: { size: 0.32, y: 0.6 },
};
const faceImages = new Map<string, Promise<HTMLImageElement>>();
const loadImg = (src: string) =>
  new Promise<HTMLImageElement>((resolve, reject) => {
    const i = new Image();
    i.onload = () => resolve(i);
    i.onerror = reject;
    i.src = src;
  });

/** Imagem pronta para uma face (ícone centralizado, pintado ou não). Fica em cache. */
export function faceImage(src: string, die: string, tint: string | null, adj: DiceAdjust = NO_ADJUST): Promise<HTMLImageElement> {
  const key = `${die}|${tint}|${adj.x},${adj.y},${adj.escala}|${src.slice(-40)}|${src.length}`;
  let p = faceImages.get(key);
  if (!p) {
    p = loadImg(src).then((icon) => {
      const c = document.createElement("canvas");
      c.width = c.height = FACE_IMG;
      const ctx = c.getContext("2d")!;
      const at = ICON_AT[die] ?? ICON_AT.d6!;
      const size = FACE_IMG * at.size * adj.escala;
      const x = FACE_IMG / 2 - size / 2 + (adj.x / 100) * FACE_IMG;
      const y = FACE_IMG * at.y - size / 2 + (adj.y / 100) * FACE_IMG;
      ctx.drawImage(icon, x, y, size, size);
      if (tint) {
        ctx.globalCompositeOperation = "source-in";
        ctx.fillStyle = tint;
        ctx.fillRect(0, 0, FACE_IMG, FACE_IMG);
      }
      return loadImg(c.toDataURL("image/png"));
    });
    faceImages.set(key, p);
  }
  return p;
}

/** Reduz uma imagem enviada para um quadrado de até 128 px (cabe nas preferências e fica nítida na face). */
export async function prepareFaceUpload(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const side = Math.min(bitmap.width, bitmap.height);
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  c.getContext("2d")!.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, 128, 128);
  bitmap.close();
  return c.toDataURL("image/png");
}

const TYPES = ["d4", "d6", "d8", "d10", "d12", "d20", "d100"];
const originals = new Map<string, unknown[]>();

/**
 * Prepara a mesa com o estilo (cor, material, textura, som e reflexo). Devolve duas funções para chamar em volta
 * da rolagem, sem nada assíncrono no meio: `before` põe fonte e rótulos nos moldes; `after` ajusta o vidro e
 * devolve os moldes ao normal.
 */
import type { Relabel } from "./diceNotation";
export type { Relabel };

export async function prepareDice(b: DiceBoxLike, prefs: DicePrefs, rollerColor?: string, relabel: Relabel = {}) {
  const family = await loadDiceFont(prefs.fonte);
  const font = prefs.numerais === "ascii" ? `${terminalFont.style.fontFamily}, monospace` : `${family}, sans-serif`;
  if (prefs.numerais === "ascii") await loadDiceFont("terminal");
  const background = prefs.cor ?? rollerColor ?? "#7a1e2b";
  const foreground = prefs.numeros ?? readableOn(background);
  const material = DICE_MATERIALS.find((m) => m.id === prefs.material)?.lib ?? "plastic";
  if (prefs.material === "vidro" || prefs.material === "metal") await ensureEnvironment(b).catch((e: unknown) => console.warn("reflexo dos dados", e));
  await b.updateConfig({
    sounds: prefs.som,
    volume: prefs.volume,
    theme_customColorset: {
      name: `s-${background}-${foreground}-${outlineColor(prefs, background, foreground)}-${material}-${prefs.textura}`,
      foreground,
      background,
      outline: outlineColor(prefs, background, foreground),
      texture: prefs.textura,
      material,
    },
  });

  // Imagens do maior número e do 1, montadas por tipo de dado antes da rolagem (o desenho das faces é síncrono).
  const tint = prefs.imagemCor ? foreground : null;
  const images: Record<string, { max?: HTMLImageElement; min?: HTMLImageElement }> = {};
  if (prefs.imagemMax || prefs.imagemMin)
    await Promise.all(
      TYPES.filter((t) => t !== "d4").map(async (t) => {
        const adj = labelAdjust(prefs, t);
        images[t] = {
          max: prefs.imagemMax ? await faceImage(prefs.imagemMax, t, tint, adj).catch(() => undefined) : undefined,
          min: prefs.imagemMin ? await faceImage(prefs.imagemMin, t, tint, adj).catch(() => undefined) : undefined,
        };
      }),
    );

  const before = () => {
    const f = b.DiceFactory;
    if (!f) return;
    patchFactory(f);
    f.__adjustFor = (die: string) => labelAdjust(prefs, die);
    for (const t of TYPES) {
      const die = f.get(t);
      if (!originals.has(t)) originals.set(t, [...die.labels]);
      die.font = font;
      const base = originals.get(t)!;
      if (die.shape === "d4") continue; // rótulos do d4 são outra estrutura: só a fonte muda
      let labels = base.map((l) => (prefs.numerais === "ascii" && typeof l === "string" ? asciiNumber(l) : l));
      // A biblioteca guarda a lista de rótulos duplicada (e usa a primeira cópia): troca pelo valor, em todas.
      const max: unknown = images[t]?.max ?? prefs.simbolo;
      const min: unknown = images[t]?.min ?? prefs.simboloMin;
      const maxLabel = base[base.length - 1];
      const minLabel = base.find((l) => typeof l === "string" && l.trim() !== "");
      if (max || min) labels = labels.map((l, i) => (max && base[i] === maxLabel ? max : min && base[i] === minLabel ? min : l));
      const rl = relabel[t];
      if (rl) {
        // Valor de cada rótulo pela posição (o "0" do d10 é o 10); a lista vem duplicada, as duas cópias iguais.
        const faces = base.filter((l) => typeof l === "string" && l.trim() !== "").length / 2 || 1;
        let k = 0;
        labels = base.map((l) => (typeof l === "string" && l.trim() !== "" ? rl((k++ % faces) + 1) : l));
      }
      die.labels = labels;
    }
    f.materials_cache = {};
  };
  const after = () => {
    const f = b.DiceFactory;
    if (f) for (const t of TYPES) if (originals.has(t)) f.get(t).labels = [...originals.get(t)!];
    if (prefs.material === "vidro") {
      // Os dados nascem nos primeiros quadros da animação: ajusta o vidro por um instante, até todos existirem.
      const glass = () => {
        for (const d of b.diceList ?? [])
          for (const m of d.material ?? []) {
            if (m.opacity === 0.7) continue;
            m.transparent = true;
            m.opacity = 0.7;
            m.envMapIntensity = 1.3;
            m.needsUpdate = true;
          }
      };
      glass();
      const t = setInterval(glass, 60);
      setTimeout(() => clearInterval(t), 1500);
    }
  };
  return { before, after };
}

/** Crítico de d20 na rolagem: "sucesso" (20 natural), "falha" (1 natural) ou nada. */
export function critOf(dice: Array<{ sides: number; value: number; discarded?: boolean }>): "sucesso" | "falha" | null {
  const d20 = dice.filter((d) => d.sides === 20 && !d.discarded);
  if (d20.some((d) => d.value === 20)) return "sucesso";
  if (d20.length && d20.every((d) => d.value === 1)) return "falha";
  return null;
}

export { diceNotation } from "./diceNotation";
