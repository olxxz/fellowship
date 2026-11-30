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
  /** Ajuste fino por fonte (cada fonte tem tamanho e linha diferentes). */
  ajustes: Partial<Record<DiceFont, DiceAdjust>>;
  /** Cor do dado; nulo = a cor de quem rolou (personagem ou pessoa). */
  cor: string | null;
  /** Cor dos números; nulo = automática (clara ou escura, conforme o dado). */
  numeros: string | null;
  material: DiceMaterial;
  /** Textura da biblioteca ("none" = lisa). */
  textura: string;
  /** Símbolo no lugar do maior número (o 20 do d20, o 6 do d6…); vazio = número. */
  simbolo: string;
  /** Brilho no 20 natural e rachadura no 1 natural. */
  criticos: boolean;
  som: boolean;
  /** 0 a 100. */
  volume: number;
}

export const DEFAULT_DICE: DicePrefs = {
  fonte: "classica",
  numerais: "normal",
  auto: true,
  ajustes: {},
  cor: null,
  numeros: null,
  material: "plastico",
  textura: "none",
  simbolo: "",
  criticos: true,
  som: false,
  volume: 60,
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
export function loadDicePrefs(): DicePrefs {
  try {
    return parseDicePrefs(localStorage.getItem(KEY));
  } catch {
    return DEFAULT_DICE;
  }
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
    __adjust?: LabelAdjust | null;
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
export function drawLabel(ctx: CanvasRenderingContext2D, raw: unknown, x: number, y: number, adj: LabelAdjust, draw: (t: string, x: number, y: number) => void) {
  const text = String(raw);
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
      draw(text, last.x0, last.y0);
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
    // Largura demais (ex.: "100" em fonte larga): encolhe para caber na face.
    const width = (m.actualBoundingBoxRight + m.actualBoundingBoxLeft) * k;
    if (width > face * 0.5) k *= (face * 0.5) / width;
  }
  lastPos.set(ctx, { x0, y0 });
  lastScale.set(ctx, k / adj.escala);
  ctx.save();
  ctx.translate(x + (adj.x / 100) * face, cy + (adj.y / 100) * face);
  ctx.scale(k, k);
  draw(text, x0, y0);
  ctx.restore();
}
/** Envolve o desenho das faces da biblioteca (uma vez por mesa) para passar por drawLabel. */
function patchFactory(f: NonNullable<DiceBoxLike["DiceFactory"]>) {
  if (f.__patched || !f.createTextMaterial) return;
  const original = f.createTextMaterial.bind(f);
  f.createTextMaterial = (...args: unknown[]) => {
    const adj = f.__adjust;
    if (!adj) return original(...args);
    const proto = CanvasRenderingContext2D.prototype;
    const fill = proto.fillText;
    const stroke = proto.strokeText;
    proto.fillText = function (this: CanvasRenderingContext2D, t: string, x: number, y: number) {
      drawLabel(this, t, x, y, adj, (tt, xx, yy) => fill.call(this, tt, xx, yy));
    };
    proto.strokeText = function (this: CanvasRenderingContext2D, t: string, x: number, y: number) {
      drawLabel(this, t, x, y, adj, (tt, xx, yy) => stroke.call(this, tt, xx, yy));
    };
    try {
      return original(...args);
    } finally {
      proto.fillText = fill;
      proto.strokeText = stroke;
    }
  };
  f.__patched = true;
}

/** Ajuste que vale para a fonte escolhida (o automático não vale para os números em ASCII, de várias linhas). */
export function labelAdjust(prefs: DicePrefs): LabelAdjust {
  return { ...NO_ADJUST, ...prefs.ajustes[prefs.fonte], auto: prefs.auto && prefs.numerais !== "ascii" };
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

const TYPES = ["d4", "d6", "d8", "d10", "d12", "d20", "d100"];
const originals = new Map<string, unknown[]>();

/**
 * Prepara a mesa com o estilo (cor, material, textura, som e reflexo). Devolve duas funções para chamar em volta
 * da rolagem, sem nada assíncrono no meio: `before` põe fonte e rótulos nos moldes; `after` ajusta o vidro e
 * devolve os moldes ao normal.
 */
export async function prepareDice(b: DiceBoxLike, prefs: DicePrefs, rollerColor?: string) {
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
    theme_customColorset: { name: `s-${background}-${foreground}-${material}-${prefs.textura}`, foreground, background, outline: background, texture: prefs.textura, material },
  });

  const before = () => {
    const f = b.DiceFactory;
    if (!f) return;
    patchFactory(f);
    f.__adjust = labelAdjust(prefs);
    for (const t of TYPES) {
      const die = f.get(t);
      if (!originals.has(t)) originals.set(t, [...die.labels]);
      die.font = font;
      const base = originals.get(t)!;
      if (die.shape === "d4") continue; // rótulos do d4 são outra estrutura: só a fonte muda
      let labels = base.map((l) => (prefs.numerais === "ascii" && typeof l === "string" ? asciiNumber(l) : l));
      if (prefs.simbolo) labels = [...labels.slice(0, -1), prefs.simbolo];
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
