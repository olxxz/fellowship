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
  /** Desenho em várias cores sobre o dado (gradiente, metades, manchas…), com a segunda cor. */
  padrao: DicePattern;
  cor2: string;
  /** Estilo próprio de um tipo de dado (o d20 dourado e o resto azul): o que estiver aqui vale só para ele. */
  porDado: Partial<Record<string, DieStyle>>;
  /** Sets guardados (estilos com nome); um tipo de dado pode usar um set inteiro. */
  sets: DiceSet[];
}

export type DicePattern = "liso" | "gradiente" | "metade" | "manchas" | "listras" | "veios";
export const DICE_PATTERNS: Array<{ id: DicePattern; nome: string }> = [
  { id: "liso", nome: "Uma cor" },
  { id: "gradiente", nome: "Gradiente" },
  { id: "metade", nome: "Duas metades" },
  { id: "manchas", nome: "Manchas" },
  { id: "listras", nome: "Listras" },
  { id: "veios", nome: "Veios" },
];

export interface DieStyle {
  /** Usa um set guardado inteiro (o resto deste objeto ajusta por cima). */
  set?: string;
  cor?: string | null;
  numeros?: string | null;
  material?: DiceMaterial;
  textura?: string;
  padrao?: DicePattern;
  cor2?: string;
}

export interface DiceSet {
  id: string;
  nome: string;
  estilo: Partial<DicePrefs>;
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
  padrao: "liso",
  cor2: "#d4a24c",
  porDado: {},
  sets: [],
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
  const { set: setId, ...rest } = own;
  const fromSet = setId ? prefs.sets?.find((x) => x.id === setId)?.estilo : undefined;
  const changes = Object.fromEntries(Object.entries(rest).filter(([, v]) => v !== undefined));
  // Um set não traz sets nem estilos por dado (só a aparência).
  const { sets: _s, porDado: _p, ...look } = (fromSet ?? {}) as Partial<DicePrefs>;
  void _s;
  void _p;
  return { ...prefs, ...look, ...changes };
}

// --- Padrões em várias cores -------------------------------------------------------------------------------------
const patterns = new Map<string, Promise<HTMLImageElement>>();
/** Desenho da face com as duas cores (vira a "textura" do dado, por baixo dos números). */
export function patternImage(kind: DicePattern, c1: string, c2: string): Promise<HTMLImageElement> | null {
  if (kind === "liso") return null;
  const key = `${kind}|${c1}|${c2}`;
  let p = patterns.get(key);
  if (!p) {
    const S = 256;
    const c = document.createElement("canvas");
    c.width = c.height = S;
    const g = c.getContext("2d")!;
    g.fillStyle = c1;
    g.fillRect(0, 0, S, S);
    if (kind === "gradiente") {
      const lg = g.createLinearGradient(0, 0, S, S);
      lg.addColorStop(0, c1);
      lg.addColorStop(1, c2);
      g.fillStyle = lg;
      g.fillRect(0, 0, S, S);
    } else if (kind === "metade") {
      g.fillStyle = c2;
      g.beginPath();
      g.moveTo(S, 0);
      g.lineTo(S, S);
      g.lineTo(0, S);
      g.closePath();
      g.fill();
    } else if (kind === "manchas") {
      g.fillStyle = c2;
      // Sempre as mesmas manchas (o desenho não muda a cada rolagem).
      let seed = 7;
      const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
      for (let i = 0; i < 14; i++) {
        g.globalAlpha = 0.55 + rnd() * 0.45;
        g.beginPath();
        g.arc(rnd() * S, rnd() * S, 12 + rnd() * 34, 0, Math.PI * 2);
        g.fill();
      }
      g.globalAlpha = 1;
    } else if (kind === "listras") {
      g.fillStyle = c2;
      for (let x = -S; x < S * 2; x += 48) {
        g.beginPath();
        g.moveTo(x, 0);
        g.lineTo(x + 22, 0);
        g.lineTo(x + 22 + S, S);
        g.lineTo(x + S, S);
        g.closePath();
        g.fill();
      }
    } else if (kind === "veios") {
      g.strokeStyle = c2;
      g.lineCap = "round";
      let seed = 11;
      const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
      for (let i = 0; i < 9; i++) {
        g.globalAlpha = 0.5 + rnd() * 0.5;
        g.lineWidth = 2 + rnd() * 7;
        g.beginPath();
        g.moveTo(rnd() * S, 0);
        g.bezierCurveTo(rnd() * S, S * 0.33, rnd() * S, S * 0.66, rnd() * S, S);
        g.stroke();
      }
      g.globalAlpha = 1;
    }
    p = new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = reject;
      i.src = c.toDataURL("image/png");
    });
    patterns.set(key, p);
  }
  return p;
}

const COLOR_FIELDS = [
  "colordata",
  "label_color",
  "dice_color",
  "label_outline",
  "dice_texture",
  "dice_material",
  "edge_color",
  "dice_color_rand",
  "label_color_rand",
  "label_outline_rand",
  "dice_texture_rand",
  "dice_material_rand",
  "edge_color_rand",
];

/** Faz a biblioteca usar a cor e o material de um tipo de dado na hora de criar o material daquele dado. */
function patchMaterials(f: NonNullable<DiceBoxLike["DiceFactory"]>) {
  const any = f as unknown as Record<string, unknown> & {
    createMaterials?: (...a: unknown[]) => unknown;
    applyColorSet?: (c: unknown) => void;
    setMaterialInfo?: () => void;
    __colorsetFor?: (t: string) => unknown;
    __mpatched?: boolean;
  };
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
 * Rola uma notação da biblioteca ("1d20+2d6@17,3,4") com o estilo (cada tipo de dado com o seu, se tiver). `append`:
 * soma aos dados que já estão na mesa.
 */
export async function rollStyled(b: DiceBoxLike, prefs: DicePrefs, color: string | undefined, notation: string, append = false, relabel: Relabel = {}): Promise<unknown> {
  const { before, after } = await prepareDice(b, prefs, color, relabel);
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

/**
 * Fecha a mesa de dados: some com o canvas e devolve a memória da placa de vídeo (texturas, malhas, o contexto WebGL).
 * Depois disso a caixa não serve mais; a próxima rolagem cria outra. A biblioteca deixa um ouvinte de "resize" na
 * janela que não dá para tirar: ele passa a não fazer nada.
 */
export function disposeDiceBox(b: DiceBoxLike) {
  type Disposable = { dispose?: () => void };
  type Obj = { geometry?: Disposable; material?: Disposable | Disposable[]; children?: Obj[] };
  const box = b as unknown as {
    clearDice: () => void;
    renderer?: { dispose: () => void; forceContextLoss: () => void; render: () => void; domElement: HTMLCanvasElement };
    scene?: Obj & { clear?: () => void; environment: unknown };
    DiceFactory?: { materials_cache: Record<string, { composite?: Disposable; bump?: Disposable | null }>; geometries: Record<string, Disposable> };
    setDimensions: () => void;
  };
  try {
    box.clearDice();
  } catch {
    // A caixa pode ter falhado no meio da criação; segue liberando o que existir.
  }
  const material = (m: Disposable | Disposable[] | undefined) => {
    for (const x of Array.isArray(m) ? m : m ? [m] : []) {
      for (const v of Object.values(x)) if (v && typeof v === "object" && "isTexture" in v) (v as Disposable).dispose?.();
      x.dispose?.();
    }
  };
  const walk = (o: Obj) => {
    o.geometry?.dispose?.();
    material(o.material);
    o.children?.forEach(walk);
  };
  if (box.scene) {
    walk(box.scene);
    (box.scene.environment as Disposable | null)?.dispose?.();
    box.scene.environment = null;
    box.scene.clear?.();
  }
  envs.delete(b);
  for (const c of Object.values(box.DiceFactory?.materials_cache ?? {})) {
    c.composite?.dispose?.();
    c.bump?.dispose?.();
  }
  for (const g of Object.values(box.DiceFactory?.geometries ?? {})) g?.dispose?.();
  if (box.DiceFactory) box.DiceFactory.materials_cache = {};
  const r = box.renderer;
  if (r) {
    r.dispose();
    r.forceContextLoss();
    r.domElement.remove();
    r.render = () => undefined;
  }
  box.setDimensions = () => undefined;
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
  // Cada tipo de dado pode ter o seu estilo (de um set ou ajustado só para ele).
  const per = Object.fromEntries(TYPES.map((t) => [t, prefsForDie(prefs, t)])) as Record<string, DicePrefs>;
  const fonts: Record<string, string> = {};
  for (const t of TYPES) {
    const p = per[t]!;
    fonts[t] = p.numerais === "ascii" ? `${terminalFont.style.fontFamily}, monospace` : `${await loadDiceFont(p.fonte)}, sans-serif`;
    if (p.numerais === "ascii") await loadDiceFont("terminal");
  }
  const look = (p: DicePrefs) => {
    const background = p.cor ?? rollerColor ?? "#7a1e2b";
    const foreground = p.numeros ?? readableOn(background);
    const material = DICE_MATERIALS.find((m) => m.id === p.material)?.lib ?? "plastic";
    const outline = outlineColor(p, background, foreground);
    return { background, foreground, material, outline, name: `s-${background}-${foreground}-${outline}-${material}-${p.textura}` };
  };
  const main = look(prefs);
  if (TYPES.some((t) => per[t]!.material === "vidro" || per[t]!.material === "metal")) await ensureEnvironment(b).catch((e: unknown) => console.warn("reflexo dos dados", e));
  await b.updateConfig({
    sounds: prefs.som,
    volume: prefs.volume,
    theme_customColorset: { name: main.name, foreground: main.foreground, background: main.background, outline: main.outline, texture: prefs.textura, material: main.material },
  });

  // Cor, material, textura e padrão por tipo de dado, aplicados na hora de criar o material de cada dado.
  const f0 = b.DiceFactory as (NonNullable<DiceBoxLike["DiceFactory"]> & { __colorsetFor?: (t: string) => unknown }) | undefined;
  const colors = (b as unknown as { DiceColors?: { makeColorSet: (c: Record<string, unknown>) => Promise<Record<string, unknown>> } }).DiceColors;
  const sets: Record<string, unknown> = {};
  if (f0 && colors) {
    patchMaterials(f0);
    for (const t of TYPES) {
      const p = per[t]!;
      const own = p !== prefs || p.padrao !== "liso";
      if (!own) continue;
      const l = look(p);
      const cs = await colors.makeColorSet({ name: `${l.name}-${t}`, foreground: l.foreground, background: l.background, outline: l.outline, texture: p.textura, material: l.material });
      const img = patternImage(p.padrao, l.background, p.cor2);
      // Com padrão, o desenho entra no lugar da textura (objeto novo: o da biblioteca é compartilhado).
      sets[t] = img ? { ...cs, texture: { name: `padrao-${p.padrao}`, composite: "source-over", texture: await img, material: l.material } } : cs;
    }
    f0.__colorsetFor = (t: string) => sets[t];
  }

  // Imagens do maior número e do 1, montadas por tipo de dado antes da rolagem (o desenho das faces é síncrono).
  const images: Record<string, { max?: HTMLImageElement; min?: HTMLImageElement }> = {};
  await Promise.all(
    TYPES.filter((t) => t !== "d4").map(async (t) => {
      const p = per[t]!;
      if (!p.imagemMax && !p.imagemMin) return;
      const tint = p.imagemCor ? look(p).foreground : null;
      const adj = labelAdjust(p, t);
      images[t] = {
        max: p.imagemMax ? await faceImage(p.imagemMax, t, tint, adj).catch(() => undefined) : undefined,
        min: p.imagemMin ? await faceImage(p.imagemMin, t, tint, adj).catch(() => undefined) : undefined,
      };
    }),
  );

  const before = () => {
    const f = b.DiceFactory;
    if (!f) return;
    patchFactory(f);
    f.__adjustFor = (die: string) => labelAdjust(per[die] ?? prefs, die);
    for (const t of TYPES) {
      const p = per[t]!;
      const die = f.get(t);
      if (!originals.has(t)) originals.set(t, [...die.labels]);
      die.font = fonts[t]!;
      const base = originals.get(t)!;
      if (die.shape === "d4") continue; // rótulos do d4 são outra estrutura: só a fonte muda
      let labels = base.map((l) => (p.numerais === "ascii" && typeof l === "string" ? asciiNumber(l) : l));
      // A biblioteca guarda a lista de rótulos duplicada (e usa a primeira cópia): troca pelo valor, em todas.
      const max: unknown = images[t]?.max ?? p.simbolo;
      const min: unknown = images[t]?.min ?? p.simboloMin;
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
    if (TYPES.some((t) => per[t]!.material === "vidro")) {
      // Os dados nascem nos primeiros quadros da animação: ajusta o vidro por um instante, até todos existirem.
      const glass = () => {
        for (const d of b.diceList ?? []) {
          const type = (d as { notation?: { type?: string } }).notation?.type ?? "";
          if ((per[type] ?? prefs).material !== "vidro") continue;
          for (const m of d.material ?? []) {
            if (m.opacity === 0.7) continue;
            m.transparent = true;
            m.opacity = 0.7;
            m.envMapIntensity = 1.3;
            m.needsUpdate = true;
          }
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

// --- Na sua tela -------------------------------------------------------------------------------------------------
// Tamanho dos dados e quanto tempo ficam na mesa: só para quem está vendo (acessibilidade), não vai para os outros.

export interface DiceView {
  /** Tamanho dos dados, em % (50 a 200). */
  tamanho: number;
  /** Segundos que os dados ficam na mesa depois de parar (0 = até a próxima rolagem sumir com eles). */
  permanencia: number;
}
export const DEFAULT_VIEW: DiceView = { tamanho: 100, permanencia: 4 };
export const VIEW_KEY = "dados:tela";

export function parseDiceView(raw: string | null): DiceView {
  try {
    return raw ? { ...DEFAULT_VIEW, ...(JSON.parse(raw) as Partial<DiceView>) } : DEFAULT_VIEW;
  } catch {
    return DEFAULT_VIEW;
  }
}
export function loadDiceView(): DiceView {
  try {
    return parseDiceView(localStorage.getItem(`fellowship:${VIEW_KEY}`));
  } catch {
    return DEFAULT_VIEW;
  }
}

/** Muda o tamanho dos próximos dados (a física é só a animação: o resultado já vem do servidor). */
export function setDiceSize(b: DiceBoxLike, pct: number) {
  const any = b as unknown as { baseScale: number; __base?: number };
  any.__base ??= any.baseScale;
  const target = (any.__base * Math.min(200, Math.max(50, pct))) / 100;
  if (Math.abs(any.baseScale - target) < 0.01) return;
  any.baseScale = target;
  const f = b.DiceFactory as unknown as { baseScale: number; geometries: Record<string, unknown>; materials_cache: Record<string, unknown> } | undefined;
  if (f) {
    f.baseScale = target;
    f.geometries = {};
    f.materials_cache = {};
  }
}

/** Trava os dados que já pararam: um dado novo bate neles sem virar a face que ficou para cima. */
export function freezeDice(b: DiceBoxLike) {
  for (const d of (b.diceList ?? []) as unknown as Array<{
    body?: {
      type: number;
      velocity: { set: (x: number, y: number, z: number) => void };
      angularVelocity: { set: (x: number, y: number, z: number) => void };
      mass: number;
      updateMassProperties?: () => void;
    };
  }>) {
    const body = d.body;
    if (!body || body.type === 2) continue;
    body.velocity.set(0, 0, 0);
    body.angularVelocity.set(0, 0, 0);
    body.type = 2; // estático (cannon-es: Body.STATIC)
    body.mass = 0;
    body.updateMassProperties?.();
  }
}

/** Posição na tela (px, dentro do palco) de cada dado na mesa, para mostrar quem rolou ao passar o mouse. */
export function dieScreenPositions(b: DiceBoxLike, rect: { width: number; height: number }) {
  const cam = (b as unknown as { camera?: unknown }).camera;
  if (!cam) return [];
  return ((b.diceList ?? []) as unknown as Array<{ position: { clone: () => { project: (c: unknown) => { x: number; y: number } } } }>).map((d) => {
    const p = d.position.clone().project(cam);
    return { x: ((p.x + 1) / 2) * rect.width, y: ((1 - p.y) / 2) * rect.height };
  });
}
