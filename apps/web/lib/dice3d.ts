"use client";

// Dados 3D (biblioteca @3d-dice/dice-box-threejs) com estilos: cor, material e a fonte dos números.
// A fonte fica no "molde" de cada tipo de dado, que a biblioteca guarda num cache global (vale para todas as mesas
// abertas); por isso a fonte é trocada logo antes de cada rolagem, que cria os dados na hora.
import { terminalFont } from "@/lib/fonts";

export type DiceStyleId = "classico" | "terminal" | "fosforo" | "bronze" | "pergaminho" | "vidro";

export interface DiceStyle {
  id: DiceStyleId;
  nome: string;
  descricao: string;
  /** "pronto": escolhível nas configurações. "ideia": só na página de estilos, para testar. */
  status: "pronto" | "ideia";
  font: () => string;
  /** Cores da rolagem (`color` é a cor de quem rolou). */
  colorset: (color?: string) => { foreground: string; background: string; outline: string; material: string };
}

const DEFAULT_COLOR = "#7a1e2b";

export const DICE_STYLES: DiceStyle[] = [
  {
    id: "classico",
    nome: "Clássico",
    descricao: "O de hoje: plástico na cor de quem rolou, números brancos em Arial.",
    status: "pronto",
    font: () => "Arial",
    colorset: (c = DEFAULT_COLOR) => ({ foreground: "#ffffff", background: c, outline: "#111111", material: "plastic" }),
  },
  {
    id: "terminal",
    nome: "Terminal",
    descricao: "Números em fonte de terminal (pixel), como as artes em ASCII das aventuras. Plástico na cor de quem rolou.",
    status: "pronto",
    font: () => terminalFont.style.fontFamily,
    colorset: (c = DEFAULT_COLOR) => ({ foreground: "#ffffff", background: c, outline: "#111111", material: "plastic" }),
  },
  {
    id: "fosforo",
    nome: "Fósforo",
    descricao: "Tela de terminal antiga: dado preto e o número aceso na cor de quem rolou.",
    status: "ideia",
    font: () => terminalFont.style.fontFamily,
    colorset: (c = "#7fd18b") => ({ foreground: c, background: "#0d0f0c", outline: "#0d0f0c", material: "plastic" }),
  },
  {
    id: "bronze",
    nome: "Bronze de Vel",
    descricao: "Da saga do Sino: metal escuro e números gravados em serifa, como a inscrição do sino.",
    status: "ideia",
    font: () => "Georgia, serif",
    colorset: () => ({ foreground: "#fff1c9", background: "#a8762f", outline: "#3a2408", material: "metal" }),
  },
  {
    id: "pergaminho",
    nome: "Pergaminho",
    descricao: "Osso claro com tinta marrom, para mesas de fantasia medieval.",
    status: "ideia",
    font: () => "Georgia, serif",
    colorset: () => ({ foreground: "#4a3218", background: "#efe3c8", outline: "#efe3c8", material: "wood" }),
  },
  {
    id: "vidro",
    nome: "Vidro",
    descricao: "Translúcido na cor de quem rolou. Nesta biblioteca ainda sai quase opaco: precisa de um mapa de reflexo para brilhar de verdade.",
    status: "ideia",
    font: () => "Arial",
    colorset: (c = DEFAULT_COLOR) => ({ foreground: "#ffffff", background: c, outline: "#111111", material: "glass" }),
  },
];

export const diceStyle = (id: string | null | undefined) => DICE_STYLES.find((s) => s.id === id) ?? DICE_STYLES[0]!;

/** Estilo escolhido neste navegador (Configurações → Aparência; a mesma chave do usePref("dados")). */
const KEY = "fellowship:dados";
export function loadDiceStyle(): DiceStyleId {
  try {
    const v = localStorage.getItem(KEY);
    return DICE_STYLES.some((s) => s.id === v && s.status === "pronto") ? (v as DiceStyleId) : "classico";
  } catch {
    return "classico";
  }
}

export interface DiceBoxLike {
  initialize: () => Promise<void>;
  roll: (notation: string) => Promise<unknown>;
  add: (notation: string) => Promise<unknown>;
  clearDice: () => void;
  updateConfig: (config: Record<string, unknown>) => Promise<void> | void;
  DiceFactory?: { get: (type: string) => { font: string }; materials_cache: Record<string, unknown> };
}

/** Cria a mesa de dados num elemento (por seletor CSS). A biblioteca só baixa na primeira vez. */
export async function createDiceBox(selector: string, opts: { scale?: number } = {}): Promise<DiceBoxLike> {
  const mod = await import("@3d-dice/dice-box-threejs");
  const DiceBox = (mod as unknown as { default: new (selector: string, config: Record<string, unknown>) => DiceBoxLike }).default;
  const b = new DiceBox(selector, {
    sounds: false,
    shadows: true,
    theme_material: "plastic",
    theme_customColorset: { name: "fellowship", foreground: "#f5efe6", background: DEFAULT_COLOR, outline: "#1a0d10", texture: "none", material: "plastic" },
    light_intensity: 0.9,
    gravity_multiplier: 400,
    baseScale: opts.scale ?? 90,
    strength: 1.2,
  });
  await b.initialize();
  return b;
}

const TYPES = ["d4", "d6", "d8", "d10", "d12", "d20", "d100"];

/** Prepara cor, material e fonte do estilo (a fonte precisa estar carregada antes de desenhar as faces). */
export async function prepareStyle(b: DiceBoxLike, style: DiceStyle, color?: string) {
  const font = style.font();
  try {
    await document.fonts.load(`40pt ${font}`);
  } catch {
    // sem a API de fontes: desenha com o que tiver
  }
  const c = style.colorset(color);
  await b.updateConfig({ theme_customColorset: { name: `${style.id}-${color ?? "padrao"}`, ...c, texture: "none" } });
  return () => {
    // Logo antes de rolar (síncrono): fonte nos moldes e cache de texturas limpo, para não reaproveitar outra fonte.
    const f = b.DiceFactory;
    if (!f) return;
    for (const t of TYPES) f.get(t).font = font;
    f.materials_cache = {};
  };
}
