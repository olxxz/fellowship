// Geometria do mapa, em quadrados (1 unidade = 1 quadrado da grade). Sem navegador nem PixiJS: a régua, as áreas, a
// borracha e a névoa usam estas funções, e os testes também.
import type { MapDiagonal, MapDrawing, MapFogOp } from "@fellowship/db";

export type Pt = readonly [number, number];

/** Abertura do cone: a largura na ponta igual ao comprimento (como em D&D): meio-ângulo de atan(1/2) ≈ 26,6°. */
export const CONE_HALF_ANGLE = Math.atan(0.5);

/**
 * Distância em quadrados de `a` até `b`, pela regra da cena:
 * - igual: cada passo diagonal vale um quadrado (D&D 5e);
 * - alternada: as diagonais valem 1, 2, 1, 2… (D&D 3.5, Pathfinder);
 * - real: a distância de régua.
 */
export function distance(a: Pt, b: Pt, rule: MapDiagonal): number {
  const dx = Math.abs(b[0] - a[0]);
  const dy = Math.abs(b[1] - a[1]);
  if (rule === "real") return Math.hypot(dx, dy);
  const long = Math.max(dx, dy);
  const short = Math.min(dx, dy);
  if (rule === "alternada") return long + Math.floor(short / 2);
  return long;
}

/** Distância de um caminho com várias paradas (soma dos trechos; na alternada a contagem de diagonais continua). */
export function pathDistance(points: readonly Pt[], rule: MapDiagonal): number {
  if (rule !== "alternada") {
    let total = 0;
    for (let i = 1; i < points.length; i++) total += distance(points[i - 1]!, points[i]!, rule);
    return total;
  }
  let straight = 0;
  let diagonals = 0;
  for (let i = 1; i < points.length; i++) {
    const dx = Math.abs(points[i]![0] - points[i - 1]![0]);
    const dy = Math.abs(points[i]![1] - points[i - 1]![1]);
    diagonals += Math.min(dx, dy);
    straight += Math.abs(dx - dy);
  }
  return straight + diagonals + Math.floor(diagonals / 2);
}

const fmt = (n: number, digits = 1) => n.toLocaleString("pt-BR", { maximumFractionDigits: digits });

/** "6 quadrados · 9 m". Quadrados com uma casa quando não são inteiros. */
export function formatDistance(squares: number, size: number, unit: string): string {
  const q = Math.round(squares * 10) / 10;
  const label = `${fmt(q)} ${q === 1 ? "quadrado" : "quadrados"}`;
  return `${label} · ${fmt(q * size)} ${unit}`;
}

/** Encaixa num passo da grade (0,5: centros e cantos dos quadrados). */
export function snap(p: Pt, step = 0.5): Pt {
  return [Math.round(p[0] / step) * step, Math.round(p[1] / step) * step];
}

/** Centro do quadrado onde o ponto cai. */
export function cellCenter(p: Pt): Pt {
  return [Math.floor(p[0]) + 0.5, Math.floor(p[1]) + 0.5];
}

/** Polígono do cone que sai de `origin` e aponta para `tip` (comprimento = distância até a ponta). */
export function conePolygon(origin: Pt, tip: Pt, segments = 16): Pt[] {
  const len = Math.hypot(tip[0] - origin[0], tip[1] - origin[1]);
  if (len === 0) return [origin];
  const dir = Math.atan2(tip[1] - origin[1], tip[0] - origin[0]);
  const out: Pt[] = [origin];
  for (let i = 0; i <= segments; i++) {
    const a = dir - CONE_HALF_ANGLE + (2 * CONE_HALF_ANGLE * i) / segments;
    out.push([origin[0] + Math.cos(a) * len, origin[1] + Math.sin(a) * len]);
  }
  return out;
}

/** Retângulo de uma área em linha de `a` até `b`, com `width` quadrados de largura. */
export function lineRect(a: Pt, b: Pt, width: number): Pt[] {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  if (len === 0) return [a];
  const nx = (-(b[1] - a[1]) / len) * (width / 2);
  const ny = ((b[0] - a[0]) / len) * (width / 2);
  return [
    [a[0] + nx, a[1] + ny],
    [b[0] + nx, b[1] + ny],
    [b[0] - nx, b[1] - ny],
    [a[0] - nx, a[1] - ny],
  ];
}

/** Quadrado (cubo) com um canto em `a` e o oposto na direção de `b`: o lado é o maior dos dois deslocamentos. */
export function squareRect(a: Pt, b: Pt): Pt[] {
  const side = Math.max(Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1]));
  const sx = b[0] >= a[0] ? 1 : -1;
  const sy = b[1] >= a[1] ? 1 : -1;
  const c: Pt = [a[0] + sx * side, a[1] + sy * side];
  return [a, [c[0], a[1]], c, [a[0], c[1]]];
}

/** Contorno de uma área (para desenhar, apagar e medir). Círculo: null (use o centro e o raio). */
export function areaPolygon(kind: MapDrawing["kind"], a: Pt, b: Pt, width: number): Pt[] | null {
  switch (kind) {
    case "cone":
      return conePolygon(a, b);
    case "linha":
      return lineRect(a, b, width);
    case "quadrado":
      return squareRect(a, b);
    default:
      return null;
  }
}

/**
 * O tamanho que importa de cada área, em quadrados: o lado do quadrado; o raio do círculo e o comprimento do cone e
 * da linha pela distância real (um círculo de raio 4 é redondo, qualquer que seja a regra das diagonais da régua).
 */
export function areaSize(kind: MapDrawing["kind"], a: Pt, b: Pt): number {
  if (kind === "quadrado") return Math.max(Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1]));
  return Math.hypot(b[0] - a[0], b[1] - a[1]);
}

export const AREA_NAMES: Record<Exclude<MapDrawing["kind"], "traco">, string> = { circulo: "raio", cone: "cone", linha: "linha", quadrado: "lado" };

/** "raio 4,5 m" / "cone 9 m" / "lado 3 m" (traço livre: vazio). */
export function areaLabel(kind: MapDrawing["kind"], a: Pt, b: Pt, size: number, unit: string): string {
  if (kind === "traco") return "";
  const q = Math.round(areaSize(kind, a, b) * 10) / 10;
  return `${AREA_NAMES[kind]} ${fmt(q * size)} ${unit}`;
}

/** Distância do ponto `p` ao segmento `a`–`b`. */
export function distToSegment(p: Pt, a: Pt, b: Pt): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const l2 = dx * dx + dy * dy;
  const t = l2 === 0 ? 0 : Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2));
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
}

/** Distância do ponto até uma linha de vários pontos (um ponto só: até ele). */
export function distToPolyline(p: Pt, points: readonly Pt[]): number {
  if (points.length === 0) return Infinity;
  if (points.length === 1) return Math.hypot(p[0] - points[0]![0], p[1] - points[0]![1]);
  let best = Infinity;
  for (let i = 1; i < points.length; i++) best = Math.min(best, distToSegment(p, points[i - 1]!, points[i]!));
  return best;
}

/** O ponto está dentro do polígono? (regra par-ímpar) */
export function pointInPolygon(p: Pt, poly: readonly Pt[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i]!;
    const [xj, yj] = poly[j]!;
    if (yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** A borracha (círculo em `p` com raio `r`) pega este desenho? Áreas: por dentro ou pela borda. */
export function drawingHit(d: Pick<MapDrawing, "kind" | "points" | "width">, p: Pt, r: number): boolean {
  const pts = d.points as readonly Pt[];
  if (d.kind === "traco") return distToPolyline(p, pts) <= r + d.width / 2;
  const [a, b] = [pts[0]!, pts[1] ?? pts[0]!];
  if (d.kind === "circulo") return Math.hypot(p[0] - a[0], p[1] - a[1]) <= Math.hypot(b[0] - a[0], b[1] - a[1]) + r;
  const poly = areaPolygon(d.kind, a, b, d.width) ?? [a];
  return pointInPolygon(p, poly) || distToPolyline(p, [...poly, poly[0]!]) <= r;
}

/**
 * Simplifica um traço (Ramer–Douglas–Peucker): tira os pontos que se afastam menos de `tolerance` da reta entre os
 * vizinhos. Um traço à mão chega com centenas de pontos e fica com dezenas, sem mudar o desenho.
 */
export function simplify(points: readonly Pt[], tolerance: number): Pt[] {
  if (points.length <= 2) return [...points];
  const keep = new Uint8Array(points.length);
  keep[0] = 1;
  keep[points.length - 1] = 1;
  const stack: Array<[number, number]> = [[0, points.length - 1]];
  while (stack.length) {
    const [s, e] = stack.pop()!;
    let best = 0;
    let idx = -1;
    for (let i = s + 1; i < e; i++) {
      const dd = distToSegment(points[i]!, points[s]!, points[e]!);
      if (dd > best) [best, idx] = [dd, i];
    }
    if (idx >= 0 && best > tolerance) {
      keep[idx] = 1;
      stack.push([s, idx], [idx, e]);
    }
  }
  return points.filter((_, i) => keep[i]);
}

/** A pincelada da névoa cobre (ou descobre) este ponto? */
function fogOpContains(op: Pick<MapFogOp, "shape" | "points" | "radius">, p: Pt): boolean {
  if (op.shape === "tudo") return true;
  const pts = op.points as readonly Pt[];
  if (op.shape === "retangulo") {
    const [a, b] = [pts[0]!, pts[1] ?? pts[0]!];
    return p[0] >= Math.min(a[0], b[0]) && p[0] <= Math.max(a[0], b[0]) && p[1] >= Math.min(a[1], b[1]) && p[1] <= Math.max(a[1], b[1]);
  }
  return distToPolyline(p, pts) <= op.radius;
}

/**
 * O ponto está debaixo da névoa? A cena começa coberta; vale a última pincelada que passou por ali (revelar descobre,
 * esconder cobre de novo).
 */
export function fogCovers(ops: ReadonlyArray<Pick<MapFogOp, "mode" | "shape" | "points" | "radius">>, p: Pt): boolean {
  for (let i = ops.length - 1; i >= 0; i--) {
    const op = ops[i]!;
    if (fogOpContains(op, p)) return op.mode === "esconder";
  }
  return true;
}
