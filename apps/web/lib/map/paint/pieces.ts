// Peças: um objeto do mapa (carroça, fogueira, lobo, sabre de luz) com ESTADOS e VOLUMES. Só dados e contas, sem
// desenho; o editor de mapas e, no futuro, o compêndio e a Mesa usam o mesmo formato.
//
// Estados: a mesma peça com outra imagem (e outra luz, outros volumes). A fogueira acesa ou apagada, o lobo parado,
// andando ou atacando, a espada na bainha ou fora dela. No mapa, o mestre troca pelo menu do objeto.
//
// Volumes: o "3D dentro do 2D". A imagem é vista de cima; cada volume diz que parte dela ocupa espaço e entre que
// alturas (em metros, do chão). A luz que está entre o baixo e o cima de um volume é bloqueada por ele; a que está
// acima ou abaixo passa (como o Wall Height do Foundry, com altura de baixo e de cima). A carroça: as rodas vão de
// 0 a 0,9 m; a caçamba de 0,6 a 1,2 m. A lamparina no chão (0,3 m) passa por baixo da caçamba, mas não pelas rodas.
//
// Coordenadas das formas: frações da imagem, com o centro em 0 (de −0,5 a 0,5 na largura e na altura). Assim a forma
// acompanha o objeto em qualquer tamanho e giro.

import { boxSegments, circleSegments, type Segment } from "./lighting";

export type Shape = { type: "rect"; x: number; y: number; w: number; h: number } | { type: "circle"; x: number; y: number; r: number } | { type: "poly"; points: number[] };

export interface Volume {
  shape: Shape;
  /** Alturas, em metros: de onde a parte começa e onde termina (a caçamba começa a 0,6 m do chão). */
  bottom: number;
  top: number;
  /** Nome para o editor ("rodas", "caçamba"). */
  label?: string;
}

/** A luz que vem com a peça (a chama da fogueira acesa, a lâmina do sabre). Ponto em frações da imagem. */
export interface PieceLight {
  kind: string;
  x?: number;
  y?: number;
  /** Sem: a altura da peça. */
  height?: number;
  color?: number;
  /** false: sem o desenho da chama (o lampião, cujo vidro aceso já é o desenho da luz). */
  flame?: boolean;
  /** A peça brilha: aparece acesa mesmo no escuro (o cristal, o orbe, o vidro do lampião). */
  glow?: boolean;
}

/** O que muda de um estado para outro. O que não vier, vale o da peça. */
export interface PieceState {
  id: string;
  label: string;
  url?: string;
  volumes?: Volume[];
  /** null: este estado não tem luz (a fogueira apagada), mesmo que a peça tenha. */
  light?: PieceLight | null;
  height?: number;
}

/** O que vale num estado: a peça com o estado por cima. */
export interface ResolvedState {
  id: string;
  label: string;
  url: string;
  volumes: Volume[];
  light: PieceLight | null;
  /** A altura do topo (a luz mais baixa que isto não ilumina o topo da peça). */
  height: number;
}

/** O mínimo que uma peça precisa para resolver um estado (o AssetDef do catálogo tem isto e mais). */
export interface PieceBase {
  url: string;
  label: string;
  height?: number;
  volumes?: Volume[];
  light?: PieceLight;
  states?: PieceState[];
}

/** O estado padrão de toda peça (o primeiro da lista, ou a peça como ela é). */
export const DEFAULT_STATE = "padrao";

/** Os estados de uma peça, na ordem do menu. Sem estados próprios: um só, o padrão. */
export function stateList(p: PieceBase): Array<{ id: string; label: string }> {
  return p.states?.length ? p.states.map((s) => ({ id: s.id, label: s.label })) : [{ id: DEFAULT_STATE, label: p.label }];
}

/** A peça num estado (sem estado, ou um que não existe: o primeiro). */
export function resolveState(p: PieceBase, stateId?: string): ResolvedState {
  const s = p.states?.find((x) => x.id === stateId) ?? p.states?.[0];
  const volumes = s?.volumes ?? p.volumes ?? [];
  const light = s && s.light !== undefined ? s.light : (p.light ?? null);
  return {
    id: s?.id ?? DEFAULT_STATE,
    label: s?.label ?? p.label,
    url: s?.url ?? p.url,
    volumes,
    light,
    height: s?.height ?? p.height ?? pieceHeight(volumes, 1),
  };
}

/** A altura de uma peça pelos volumes (o topo mais alto); sem volumes, `fallback`. */
export function pieceHeight(volumes: Volume[], fallback: number) {
  return volumes.length ? Math.max(...volumes.map((v) => v.top)) : fallback;
}

/**
 * O volume bloqueia uma luz a `height` metros? Só se a luz estiver entre o baixo e o cima dele. Uma luz exatamente
 * no topo passa (a tocha presa no alto da carroça não é bloqueada pela própria carroça).
 */
export function blocks(v: Volume, height: number) {
  return height >= v.bottom && height < v.top;
}

/** Onde e como o objeto está no mapa: centro, giro e o tamanho da imagem em pixels. */
export interface Placement {
  x: number;
  y: number;
  rot: number;
  w: number;
  h: number;
}

/** As bordas de um volume no mapa (em pixels), já giradas com o objeto. */
export function volumeSegments(v: Volume, at: Placement): Segment[] {
  const c = Math.cos(at.rot);
  const s = Math.sin(at.rot);
  // Um ponto da imagem (frações) no mapa.
  const toMap = (fx: number, fy: number): [number, number] => {
    const lx = fx * at.w;
    const ly = fy * at.h;
    return [at.x + lx * c - ly * s, at.y + lx * s + ly * c];
  };
  const sh = v.shape;
  if (sh.type === "rect") {
    const [cx, cy] = toMap(sh.x, sh.y);
    return boxSegments(cx, cy, (sh.w * at.w) / 2, (sh.h * at.h) / 2, at.rot);
  }
  if (sh.type === "circle") {
    const [cx, cy] = toMap(sh.x, sh.y);
    // O raio é fração da largura.
    return circleSegments(cx, cy, sh.r * at.w);
  }
  const pts: Array<[number, number]> = [];
  for (let i = 0; i + 1 < sh.points.length; i += 2) pts.push(toMap(sh.points[i]!, sh.points[i + 1]!));
  return pts.map((a, i) => {
    const b = pts[(i + 1) % pts.length]!;
    return [a[0], a[1], b[0], b[1]] as Segment;
  });
}

/** Os volumes com a altura mudada (o mestre deixou esta carroça mais alta): baixo e cima crescem na mesma proporção. */
export function scaleVolumes(volumes: Volume[], factor: number): Volume[] {
  if (factor === 1) return volumes;
  return volumes.map((v) => ({ ...v, bottom: v.bottom * factor, top: v.top * factor }));
}

/**
 * Um contorno automático da imagem: o fecho convexo (o "elástico" em volta) dos pixels visíveis, simplificado para
 * no máximo `maxPoints` pontos. Em frações da imagem. É o ponto de partida do editor (o Godot faz igual: "criar
 * oclusor a partir do sprite"); depois o mestre ajusta.
 */
export function outlineFromAlpha(alpha: Uint8Array | Uint8ClampedArray, width: number, height: number, stride = 4, threshold = 128, maxPoints = 12): number[] {
  // As bordas de cada linha (o primeiro e o último pixel visível) bastam para o fecho convexo.
  const pts: Array<[number, number]> = [];
  const step = Math.max(1, Math.floor(height / 128));
  for (let y = 0; y < height; y += step) {
    let first = -1;
    let last = -1;
    for (let x = 0; x < width; x++) {
      if (alpha[(y * width + x) * stride + (stride - 1)]! >= threshold) {
        if (first < 0) first = x;
        last = x;
      }
    }
    if (first >= 0) pts.push([first, y], [last + 1, y], [first, y + step], [last + 1, y + step]);
  }
  const hull = convexHull(pts);
  const simple = simplifyHull(hull, maxPoints);
  return simple.flatMap(([x, y]) => [round3(x / width - 0.5), round3(y / height - 0.5)]);
}

const round3 = (v: number) => Math.round(v * 1000) / 1000;

/** Fecho convexo (cadeia monótona de Andrew), em sentido horário na tela. */
export function convexHull(points: Array<[number, number]>): Array<[number, number]> {
  const p = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (p.length < 3) return p;
  const cross = (o: [number, number], a: [number, number], b: [number, number]) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower: Array<[number, number]> = [];
  for (const q of p) {
    while (lower.length >= 2 && cross(lower[lower.length - 2]!, lower[lower.length - 1]!, q) <= 0) lower.pop();
    lower.push(q);
  }
  const upper: Array<[number, number]> = [];
  for (let i = p.length - 1; i >= 0; i--) {
    const q = p[i]!;
    while (upper.length >= 2 && cross(upper[upper.length - 2]!, upper[upper.length - 1]!, q) <= 0) upper.pop();
    upper.push(q);
  }
  return [...lower.slice(0, -1), ...upper.slice(0, -1)];
}

/** Tira, um a um, o ponto que menos muda a área, até sobrar `max` pontos (o contorno continua convexo). */
function simplifyHull(hull: Array<[number, number]>, max: number) {
  const h = [...hull];
  const area = (a: [number, number], b: [number, number], c: [number, number]) => Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]));
  while (h.length > max) {
    let best = 0;
    let bestArea = Infinity;
    for (let i = 0; i < h.length; i++) {
      const a = area(h[(i - 1 + h.length) % h.length]!, h[i]!, h[(i + 1) % h.length]!);
      if (a < bestArea) {
        bestArea = a;
        best = i;
      }
    }
    h.splice(best, 1);
  }
  return h;
}
