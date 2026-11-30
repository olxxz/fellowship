"use client";

// Dados 3D (biblioteca @3d-dice/dice-box-threejs, MIT; texturas e sons dela servidos em /dice/).
// O estilo é separado em partes que se combinam: fonte dos números, cor (do personagem ou livre), material,
// textura, símbolo no maior número, efeitos de crítico e som. Fonte e rótulos ficam nos "moldes" de cada tipo de
// dado, que a biblioteca guarda num cache global; por isso são trocados logo antes de cada rolagem (que cria os
// dados na hora) e voltam ao normal depois.
import { readableOn } from "@fellowship/ui";
import { terminalFont } from "@/lib/fonts";

export type DiceFont = "classica" | "terminal" | "ascii";
export type DiceMaterial = "plastico" | "metal" | "vidro" | "madeira";

export interface DicePrefs {
  fonte: DiceFont;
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

export const DEFAULT_DICE: DicePrefs = { fonte: "classica", cor: null, numeros: null, material: "plastico", textura: "none", simbolo: "", criticos: true, som: false, volume: 60 };

export const DICE_FONTS: Array<{ id: DiceFont; nome: string; descricao: string }> = [
  { id: "classica", nome: "Clássica", descricao: "Números em Arial, como sempre foi." },
  { id: "terminal", nome: "Terminal", descricao: "Fonte de terminal (pixel), no estilo das artes em ASCII das aventuras." },
  { id: "ascii", nome: "ASCII", descricao: "Cada número desenhado com traços e barras, como num visor de sete segmentos. Melhor nos dados grandes." },
];

export const DICE_MATERIALS: Array<{ id: DiceMaterial; nome: string; lib: string }> = [
  { id: "plastico", nome: "Plástico", lib: "plastic" },
  { id: "metal", nome: "Metal", lib: "metal" },
  { id: "vidro", nome: "Vidro", lib: "glass" },
  { id: "madeira", nome: "Madeira", lib: "wood" },
];

/** Texturas da biblioteca que fazem sentido sozinhas (as outras são temas de outros jogos). */
export const DICE_TEXTURES: Array<{ id: string; nome: string }> = [
  { id: "none", nome: "Lisa" },
  { id: "marble", nome: "Mármore" },
  { id: "wood", nome: "Madeira" },
  { id: "paper", nome: "Papel" },
  { id: "metal", nome: "Metal escovado" },
  { id: "speckles", nome: "Granito" },
  { id: "cloudy_2", nome: "Nuvens" },
  { id: "water", nome: "Água" },
  { id: "ice", nome: "Gelo" },
  { id: "fire", nome: "Fogo" },
  { id: "stars", nome: "Estrelas" },
  { id: "astral", nome: "Astral" },
  { id: "glitter", nome: "Purpurina" },
  { id: "stainedglass", nome: "Vitral" },
  { id: "dragon", nome: "Escamas de dragão" },
  { id: "skulls", nome: "Caveiras" },
];

export const DICE_SYMBOLS = ["", "⚓", "☠", "★", "♛", "✦", "☾", "☀", "♥", "⚔", "✠", "◆"];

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
    prefs: { fonte: "terminal", cor: "#0d0f0c", numeros: "#7fd18b", material: "plastico", textura: "none", simbolo: "" },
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
    return { ...DEFAULT_DICE, ...(JSON.parse(raw) as Partial<DicePrefs>) };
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
  DiceFactory?: { get: (type: string) => { font: string; labels: unknown[]; shape: string }; materials_cache: Record<string, unknown> };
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

const TYPES = ["d4", "d6", "d8", "d10", "d12", "d20", "d100"];
const originals = new Map<string, unknown[]>();

/**
 * Prepara a mesa com o estilo (cor, material, textura, som e reflexo). Devolve duas funções para chamar em volta
 * da rolagem, sem nada assíncrono no meio: `before` põe fonte e rótulos nos moldes; `after` ajusta o vidro e
 * devolve os moldes ao normal.
 */
export async function prepareDice(b: DiceBoxLike, prefs: DicePrefs, rollerColor?: string) {
  const font = prefs.fonte === "classica" ? "Arial" : `${terminalFont.style.fontFamily}, monospace`;
  if (prefs.fonte !== "classica") {
    try {
      await document.fonts.load(`40pt ${terminalFont.style.fontFamily}`);
    } catch {
      // sem a API de fontes: desenha com o que tiver
    }
  }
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
    for (const t of TYPES) {
      const die = f.get(t);
      if (!originals.has(t)) originals.set(t, [...die.labels]);
      die.font = font;
      const base = originals.get(t)!;
      if (die.shape === "d4") continue; // rótulos do d4 são outra estrutura: só a fonte muda
      let labels = base.map((l) => (prefs.fonte === "ascii" && typeof l === "string" ? asciiNumber(l) : l));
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
