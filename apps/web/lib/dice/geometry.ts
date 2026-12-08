// Geometria dos dados (d4, d6, d8, d10, d12, d20) para o renderizador próprio, sem three.js: só números, para os
// testes rodarem sem navegador.
//
// Cada dado começa como um poliedro convexo (os vértices); as faces saem de um "fecho convexo" simples (todo plano
// que tem todos os vértices de um lado é uma face). Depois as quinas são chanfradas: cada face encolhe um pouco
// para o próprio centro, e os buracos viram tiras nas arestas e polígonos nos cantos. É o chanfro que pega a luz e
// faz o dado parecer de verdade.

export type Vec3 = [number, number, number];

export const DIE_SIDES = [4, 6, 8, 10, 12, 20] as const;
export type DieSides = (typeof DIE_SIDES)[number];

const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const scale = (a: Vec3, s: number): Vec3 => [a[0] * s, a[1] * s, a[2] * s];
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a: Vec3) => Math.hypot(a[0], a[1], a[2]);
export const normalize = (a: Vec3): Vec3 => scale(a, 1 / (len(a) || 1));
const centroid = (pts: Vec3[]) => scale(pts.reduce(add, [0, 0, 0] as Vec3), 1 / pts.length);

/** Normal de um polígono (método de Newell: aguenta polígonos quase planos). */
function polygonNormal(pts: Vec3[]): Vec3 {
  const n: Vec3 = [0, 0, 0];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i]!;
    const b = pts[(i + 1) % pts.length]!;
    n[0] += (a[1] - b[1]) * (a[2] + b[2]);
    n[1] += (a[2] - b[2]) * (a[0] + b[0]);
    n[2] += (a[0] - b[0]) * (a[1] + b[1]);
  }
  return normalize(n);
}

/** Vértices de cada dado, centrados na origem e com raio perto de 1. */
function baseVertices(sides: DieSides): Vec3[] {
  const p = (1 + Math.sqrt(5)) / 2;
  switch (sides) {
    case 4:
      return [
        [1, 1, 1],
        [-1, -1, 1],
        [-1, 1, -1],
        [1, -1, -1],
      ];
    case 6:
      return [-1, 1].flatMap((x) => [-1, 1].flatMap((y) => [-1, 1].map((z): Vec3 => [x, y, z])));
    case 8:
      return [
        [1, 0, 0],
        [-1, 0, 0],
        [0, 1, 0],
        [0, -1, 0],
        [0, 0, 1],
        [0, 0, -1],
      ];
    case 10: {
      // Trapezoedro pentagonal: dois picos e um zigue-zague de 10 vértices. Com esta altura do zigue-zague
      // (e = (1 − cos 36°) / (1 + cos 36°)) as faces em pipa ficam planas.
      const e = (1 - Math.cos(Math.PI / 5)) / (1 + Math.cos(Math.PI / 5));
      const ring = Array.from({ length: 10 }, (_, i): Vec3 => [Math.cos((i * Math.PI) / 5), Math.sin((i * Math.PI) / 5), i % 2 ? -e : e]);
      return [...ring, [0, 0, 1], [0, 0, -1]];
    }
    case 12: {
      const q = 1 / p;
      const v: Vec3[] = [-1, 1].flatMap((x) => [-1, 1].flatMap((y) => [-1, 1].map((z): Vec3 => [x, y, z])));
      for (const a of [-1, 1]) for (const b of [-1, 1]) v.push([0, a * q, b * p], [a * q, b * p, 0], [a * p, 0, b * q]);
      return v;
    }
    case 20: {
      const v: Vec3[] = [];
      for (const a of [-1, 1]) for (const b of [-1, 1]) v.push([0, a, b * p], [a, b * p, 0], [b * p, 0, a]);
      return v;
    }
  }
}

export interface Polyhedron {
  vertices: Vec3[];
  /** Índices de cada face, em volta da normal de fora (anti-horário visto de fora). */
  faces: number[][];
}

/** Põe os vértices do polígono em volta do centro, no sentido anti-horário visto de fora (normal para longe da origem). */
function orderAround(indices: number[], vertices: Vec3[], outward: Vec3): number[] {
  const pts = indices.map((i) => vertices[i]!);
  const c = centroid(pts);
  const u = normalize(sub(pts[0]!, c));
  const w = cross(outward, u);
  return [...indices].sort((a, b) => {
    const da = sub(vertices[a]!, c);
    const db = sub(vertices[b]!, c);
    return Math.atan2(dot(da, w), dot(da, u)) - Math.atan2(dot(db, w), dot(db, u));
  });
}

/** Faces do fecho convexo de vértices em volta da origem. */
export function convexFaces(vertices: Vec3[]): number[][] {
  const eps = 1e-6;
  const faces: number[][] = [];
  const seen = new Set<string>();
  const n = vertices.length;
  for (let i = 0; i < n; i++)
    for (let j = i + 1; j < n; j++)
      for (let k = j + 1; k < n; k++) {
        const a = vertices[i]!;
        let normal = cross(sub(vertices[j]!, a), sub(vertices[k]!, a));
        if (len(normal) < eps) continue;
        normal = normalize(normal);
        if (dot(normal, a) < 0) normal = scale(normal, -1);
        const d = dot(normal, a);
        if (vertices.some((v) => dot(normal, v) > d + eps)) continue;
        const on = vertices.map((v, idx) => (Math.abs(dot(normal, v) - d) < 1e-4 ? idx : -1)).filter((x) => x >= 0);
        const key = [...on].sort((x, y) => x - y).join(",");
        if (seen.has(key)) continue;
        seen.add(key);
        faces.push(orderAround(on, vertices, normal));
      }
  return faces;
}

export function polyhedron(sides: DieSides): Polyhedron {
  const raw = baseVertices(sides);
  const r = Math.max(...raw.map(len));
  const vertices = raw.map((v) => scale(v, 1 / r));
  return { vertices, faces: convexFaces(vertices) };
}

/**
 * Números das faces: as opostas somam lados + 1 (como nos dados de verdade), menos no d4, que não tem faces
 * opostas. Devolve o número de cada face, na ordem das faces.
 */
export function faceValues(p: Polyhedron, sides: DieSides): number[] {
  const normals = p.faces.map((f) => polygonNormal(f.map((i) => p.vertices[i]!)));
  const values = new Array<number>(p.faces.length).fill(0);
  if (sides === 4) return values.map((_, i) => i + 1);
  let next = 1;
  for (let i = 0; i < normals.length; i++) {
    if (values[i]) continue;
    let opposite = -1;
    let best = 2;
    for (let j = 0; j < normals.length; j++) {
      if (j === i || values[j]) continue;
      const d = dot(normals[i]!, normals[j]!);
      if (d < best) [best, opposite] = [d, j];
    }
    values[i] = next;
    if (opposite >= 0) values[opposite] = sides + 1 - next;
    next += 1;
  }
  return values;
}

export interface ChamferedDie {
  sides: DieSides;
  /** Polígonos (já em volta da normal de fora). `face` é o índice da face numerada, ou -1 para chanfro e cantos. */
  polygons: Array<{ points: Vec3[]; face: number }>;
  /** Normal de fora de cada face numerada (para saber qual ficou para cima). */
  normals: Vec3[];
  /** Número de cada face. */
  values: number[];
  /** Raio do círculo que cabe na face sobre o raio do círculo que a contém (o tamanho do número na textura). */
  textScale: number;
  /** O poliedro sem chanfro (para a física). */
  hull: Polyhedron;
}

/** Dado com as quinas chanfradas. `amount`: quanto cada face encolhe (0,1 = 10%). */
export function chamferedDie(sides: DieSides, amount = 0.1): ChamferedDie {
  const hull = polyhedron(sides);
  const k = 1 - amount;
  const shrunk = hull.faces.map((f) => {
    const pts = f.map((i) => hull.vertices[i]!);
    const c = centroid(pts);
    return new Map(f.map((i, n) => [i, add(c, scale(sub(pts[n]!, c), k))]));
  });
  const fix = (points: Vec3[]) => (dot(polygonNormal(points), centroid(points)) < 0 ? [...points].reverse() : points);
  const polygons: ChamferedDie["polygons"] = hull.faces.map((f, face) => ({ points: fix(f.map((i) => shrunk[face]!.get(i)!)), face }));
  // Tiras das arestas: cada aresta é dividida por duas faces.
  const done = new Set<string>();
  hull.faces.forEach((f, fi) => {
    for (let n = 0; n < f.length; n++) {
      const a = f[n]!;
      const b = f[(n + 1) % f.length]!;
      const key = a < b ? `${a}-${b}` : `${b}-${a}`;
      if (done.has(key)) continue;
      done.add(key);
      const gi = hull.faces.findIndex((g, idx) => idx !== fi && g.includes(a) && g.includes(b));
      if (gi < 0) continue;
      polygons.push({ points: fix([shrunk[fi]!.get(a)!, shrunk[fi]!.get(b)!, shrunk[gi]!.get(b)!, shrunk[gi]!.get(a)!]), face: -1 });
    }
  });
  // Cantos: as cópias do vértice em cada face que o toca, em volta dele.
  hull.vertices.forEach((v, vi) => {
    const copies = hull.faces.map((f, fi) => (f.includes(vi) ? shrunk[fi]!.get(vi)! : null)).filter((p): p is Vec3 => p !== null);
    if (copies.length < 3) return;
    const out = normalize(v);
    const c = centroid(copies);
    const u = normalize(sub(copies[0]!, c));
    const w = cross(out, u);
    const sorted = [...copies].sort((p, q) => Math.atan2(dot(sub(p, c), w), dot(sub(p, c), u)) - Math.atan2(dot(sub(q, c), w), dot(sub(q, c), u)));
    polygons.push({ points: fix(sorted), face: -1 });
  });
  const first = polygons[0]!.points;
  const c0 = centroid(first);
  const circum = Math.max(...first.map((p) => len(sub(p, c0))));
  let inr = Infinity;
  for (let i = 0; i < first.length; i++) {
    const a = first[i]!;
    const b = first[(i + 1) % first.length]!;
    const edge = normalize(sub(b, a));
    const toC = sub(c0, a);
    inr = Math.min(inr, len(cross(edge, toC)));
  }
  return {
    sides,
    polygons,
    normals: hull.faces.map((f) => polygonNormal(f.map((i) => hull.vertices[i]!))),
    values: faceValues(hull, sides),
    textScale: inr / circum,
    hull,
  };
}

/**
 * Qual face ficou para cima, dada a rotação do dado (quatérnio x, y, z, w) e o "para cima" do mundo.
 * Devolve o índice da face.
 */
export function upFace(normals: Vec3[], q: [number, number, number, number], up: Vec3 = [0, 1, 0]): number {
  const [x, y, z, w] = q;
  let best = -1;
  let bestDot = -Infinity;
  normals.forEach((n, i) => {
    // Gira a normal pelo quatérnio: v' = v + 2w(q×v) + 2q×(q×v).
    const qv: Vec3 = [x, y, z];
    const t = scale(cross(qv, n), 2);
    const r = add(add(n, scale(t, w)), cross(qv, t));
    const d = dot(r, up);
    if (d > bestDot) [bestDot, best] = [d, i];
  });
  return best;
}
