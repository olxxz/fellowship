// As casas do editor de mapas, só a geometria (sem desenho): onde ficam as paredes, as portas e as janelas, e as
// águas do telhado. O desenho mora em components/lab/pintar/HouseLayer.ts; a Mesa usa wallsForMesa() para as paredes
// de verdade (que bloqueiam a visão).
//
// Tudo em quadrados da grade. A casa é um retângulo alinhado à grade: (x, y) é o canto de cima à esquerda.

/** Os lados da casa: n (norte, em cima), s (sul, embaixo), l (leste, à direita), o (oeste, à esquerda). */
export type Side = "n" | "s" | "l" | "o";
export const SIDES: Side[] = ["n", "l", "s", "o"];

export interface Opening {
  side: Side;
  /** Em qual quadrado do lado (0 = o primeiro, da esquerda para a direita ou de cima para baixo). */
  at: number;
  kind: "porta" | "janela";
  /** Porta aberta: deixa passar a luz (e a visão, na Mesa). Fechada, é parede. */
  aberta?: boolean;
}

export interface House {
  id: number;
  x: number;
  y: number;
  w: number;
  h: number;
  /** Os materiais (ids do catálogo). Sem parede: a primeira da lista (madeira). */
  floor: string;
  roof: string;
  wall?: string;
  /** Cor de cada material (hex); sem: a cor natural da textura. */
  colors?: { floor?: number; roof?: number; wall?: number };
  openings: Opening[];
  /** As medidas (sem: as padrão, em HOUSE_DEFAULTS). Ver houseDims(). */
  wallHeight?: number;
  wallThickness?: number;
  roofShape?: RoofShape;
  roofPitch?: number;
  eave?: number;
  /** O andar (0 = térreo, sem: térreo). A casa do primeiro andar fica em cima da do térreo. */
  level?: number;
}

/**
 * A altura de um andar, em metros: o piso do primeiro andar fica a 3 m do chão. Serve para comparar luzes de andares
 * diferentes (o lampião alto do térreo ilumina o telhado do primeiro andar se passar dessa altura mais a do telhado).
 */
export const LEVEL_HEIGHT = 3;

/** Formatos de telhado: quatro águas (padrão), duas águas (as pontas ficam em empena) e laje (plano, com mureta). */
export type RoofShape = "quatro" | "duas" | "laje";

/**
 * As medidas padrão de uma casa. Alturas em metros; espessura e beiral em quadrados (1 quadrado = 1,5 m); inclinação
 * do telhado em graus.
 */
export const HOUSE_DEFAULTS = { wallHeight: 3, wallThickness: 0.25, roofShape: "quatro" as RoofShape, roofPitch: 35, eave: 0.22 };

/** Metros por quadrado da grade. */
const M = 1.5;

/**
 * As medidas que valem numa casa, e as alturas que saem delas: `ridge` é o ponto mais alto do telhado (a cumeeira),
 * o que a luz usa para saber se ilumina o telhado (só uma luz acima dele).
 */
export function houseDims(h: House) {
  const d = { ...HOUSE_DEFAULTS, ...definedOnly({ wallHeight: h.wallHeight, wallThickness: h.wallThickness, roofShape: h.roofShape, roofPitch: h.roofPitch, eave: h.eave }) };
  // O telhado sobe da parede até o meio do lado curto (mais o beiral), na inclinação escolhida. Laje: uma mureta.
  const halfSpan = (Math.min(h.w, h.h) / 2 + d.eave) * M;
  const rise = d.roofShape === "laje" ? 0.3 : halfSpan * Math.tan((d.roofPitch * Math.PI) / 180);
  return { ...d, rise, ridge: d.wallHeight + rise };
}

function definedOnly<T extends object>(o: T): Partial<T> {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as Partial<T>;
}

/** Quantos quadrados tem um lado. */
export const sideLength = (h: Pick<House, "w" | "h">, side: Side) => (side === "n" || side === "s" ? h.w : h.h);

/** O começo e o fim de um lado, em quadrados (da esquerda para a direita, de cima para baixo). */
export function sideLine(h: Pick<House, "x" | "y" | "w" | "h">, side: Side): [[number, number], [number, number]] {
  const { x, y, w, h: hh } = h;
  if (side === "n") return [[x, y], [x + w, y]];
  if (side === "s") return [[x, y + hh], [x + w, y + hh]];
  if (side === "o") return [[x, y], [x, y + hh]];
  return [[x + w, y], [x + w, y + hh]];
}

/**
 * Os pedaços de cada lado: trechos de parede (sem abertura) e as aberturas (um quadrado cada). Paredes vizinhas
 * viram um trecho só. `from` e `to` em quadrados, contados ao longo do lado.
 */
export function wallPieces(h: House): Array<{ side: Side; from: number; to: number; opening?: Opening }> {
  const out: Array<{ side: Side; from: number; to: number; opening?: Opening }> = [];
  for (const side of SIDES) {
    const n = sideLength(h, side);
    let start = 0;
    for (let i = 0; i < n; i++) {
      const op = h.openings.find((o) => o.side === side && o.at === i);
      if (!op) continue;
      if (i > start) out.push({ side, from: start, to: i });
      out.push({ side, from: i, to: i + 1, opening: op });
      start = i + 1;
    }
    if (start < n) out.push({ side, from: start, to: n });
  }
  return out;
}

/**
 * As águas de um telhado de quatro águas sobre o retângulo (x0, y0)–(x1, y1): dois trapézios nos lados compridos e
 * dois triângulos nas pontas, a cumeeira no meio. Cada água diz para que lado ela desce (`facing`), que é o que a luz
 * usa (a virada para o sol fica mais clara). Quadrado: vira uma pirâmide (a cumeeira é um ponto).
 */
export function hipRoof(x0: number, y0: number, x1: number, y1: number): Array<{ points: number[]; facing: [number, number]; side: Side }> {
  const w = x1 - x0;
  const h = y1 - y0;
  const cx = (x0 + x1) / 2;
  const cy = (y0 + y1) / 2;
  if (w >= h) {
    const r0 = x0 + h / 2;
    const r1 = x1 - h / 2;
    return [
      { side: "n", facing: [0, -1], points: [x0, y0, x1, y0, r1, cy, r0, cy] },
      { side: "s", facing: [0, 1], points: [x1, y1, x0, y1, r0, cy, r1, cy] },
      { side: "o", facing: [-1, 0], points: [x0, y1, x0, y0, r0, cy] },
      { side: "l", facing: [1, 0], points: [x1, y0, x1, y1, r1, cy] },
    ];
  }
  const r0 = y0 + w / 2;
  const r1 = y1 - w / 2;
  return [
    { side: "o", facing: [-1, 0], points: [x0, y1, x0, y0, cx, r0, cx, r1] },
    { side: "l", facing: [1, 0], points: [x1, y0, x1, y1, cx, r1, cx, r0] },
    { side: "n", facing: [0, -1], points: [x0, y0, x1, y0, cx, r0] },
    { side: "s", facing: [0, 1], points: [x1, y1, x0, y1, cx, r1] },
  ];
}

/**
 * As águas de um telhado de duas águas: dois retângulos pelos lados compridos, a cumeeira no meio do lado curto.
 * As pontas (empenas) não têm água: a parede sobe até a cumeeira.
 */
export function gableRoof(x0: number, y0: number, x1: number, y1: number): Array<{ points: number[]; facing: [number, number]; side: Side }> {
  const cx = (x0 + x1) / 2;
  const cy = (y0 + y1) / 2;
  if (x1 - x0 >= y1 - y0)
    return [
      { side: "n", facing: [0, -1], points: [x0, y0, x1, y0, x1, cy, x0, cy] },
      { side: "s", facing: [0, 1], points: [x1, y1, x0, y1, x0, cy, x1, cy] },
    ];
  return [
    { side: "o", facing: [-1, 0], points: [x0, y1, x0, y0, cx, y0, cx, y1] },
    { side: "l", facing: [1, 0], points: [x1, y0, x1, y1, cx, y1, cx, y0] },
  ];
}

/** As águas do telhado no formato da casa. Laje: um plano só, virado para cima (`facing` [0, 0]). */
export function roofPlanes(shape: RoofShape, x0: number, y0: number, x1: number, y1: number): Array<{ points: number[]; facing: [number, number]; side: Side }> {
  if (shape === "duas") return gableRoof(x0, y0, x1, y1);
  if (shape === "laje") return [{ side: "s", facing: [0, 0], points: [x0, y0, x1, y0, x1, y1, x0, y1] }];
  return hipRoof(x0, y0, x1, y1);
}

/** A casa sob um ponto (em quadrados), a de cima primeiro. */
export function houseAt(houses: House[], px: number, py: number): House | null {
  for (let i = houses.length - 1; i >= 0; i--) {
    const h = houses[i]!;
    if (px >= h.x && px <= h.x + h.w && py >= h.y && py <= h.y + h.h) return h;
  }
  return null;
}

/**
 * O pedaço de parede mais perto de um ponto (em quadrados): o lado e o quadrado. Para pôr porta ou janela clicando
 * perto da parede, por dentro ou por fora. `null` se estiver longe (mais de `reach` quadrados) de qualquer parede.
 */
export function nearestWallCell(h: House, px: number, py: number, reach = 0.6): { side: Side; at: number } | null {
  let best: { side: Side; at: number; d: number } | null = null;
  for (const side of SIDES) {
    const [[ax, ay], [, by]] = sideLine(h, side);
    const horizontal = ay === by;
    const along = horizontal ? px - ax : py - ay;
    const n = sideLength(h, side);
    if (along < 0 || along > n) continue;
    const d = horizontal ? Math.abs(py - ay) : Math.abs(px - ax);
    if (d <= reach && (!best || d < best.d)) best = { side, at: Math.min(n - 1, Math.floor(along)), d };
  }
  return best ? { side: best.side, at: best.at } : null;
}

/**
 * Clique de porta ou janela num quadrado da parede. Janela: põe ou tira. Porta: põe fechada → abre → tira.
 * Clicar com o outro tipo troca.
 */
export function toggleOpening(h: House, side: Side, at: number, kind: Opening["kind"]): House {
  const current = h.openings.find((o) => o.side === side && o.at === at);
  const rest = h.openings.filter((o) => o !== current);
  if (current?.kind === kind) {
    if (kind === "porta" && !current.aberta) return { ...h, openings: [...rest, { ...current, aberta: true }] };
    return { ...h, openings: rest };
  }
  return { ...h, openings: [...rest, { side, at, kind }] };
}

/**
 * As paredes de verdade para a Mesa (bloqueiam a visão), em quadrados: um segmento por trecho de parede; porta vira
 * "porta" (abre e fecha); janela fica parede (não se passa, e por enquanto também não se vê através).
 */
export function wallsForMesa(h: House): Array<{ kind: "parede" | "porta"; aberta?: boolean; points: [[number, number], [number, number]] }> {
  return wallPieces(h).map((p) => {
    const [[ax, ay], [bx, by]] = sideLine(h, p.side);
    const horizontal = ay === by;
    const a: [number, number] = horizontal ? [ax + p.from, ay] : [ax, ay + p.from];
    const b: [number, number] = horizontal ? [ax + p.to, by] : [bx, ay + p.to];
    return p.opening?.kind === "porta" ? { kind: "porta", aberta: !!p.opening.aberta, points: [a, b] } : { kind: "parede", points: [a, b] };
  });
}
