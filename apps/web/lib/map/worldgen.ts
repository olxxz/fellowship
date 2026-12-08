// Matemática do mapa-múndi, sem navegador: ruído, distância até a costa e o gerador de continente.
// Os campos são grades (Float32Array, linha por linha) de largura w e altura h; 1 = terra, 0 = mar.

import { seededRandom } from "@fellowship/ui";

export interface Field {
  w: number;
  h: number;
  data: Float32Array;
}

export const field = (w: number, h: number): Field => ({ w, h, data: new Float32Array(w * h) });

/** Ruído de valor 2D com semente (suave, entre 0 e 1). */
export function noise2(seed: string) {
  const rand = seededRandom(seed);
  const perm = Uint16Array.from({ length: 512 }, () => Math.floor(rand() * 256));
  const vals = Float32Array.from({ length: 256 }, () => rand());
  const lattice = (x: number, y: number) => vals[perm[(perm[x & 255]! + y) & 511]! & 255]!;
  const fade = (t: number) => t * t * (3 - 2 * t);
  return (x: number, y: number) => {
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const fx = fade(x - xi);
    const fy = fade(y - yi);
    const a = lattice(xi, yi);
    const b = lattice(xi + 1, yi);
    const c = lattice(xi, yi + 1);
    const d = lattice(xi + 1, yi + 1);
    return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
  };
}

/** Ruído em camadas (fBm): detalhe grande + médio + fino. */
export function fbm(n: (x: number, y: number) => number, x: number, y: number, octaves = 5) {
  let sum = 0;
  let amp = 0.5;
  let freq = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += amp * n(x * freq, y * freq);
    norm += amp;
    amp *= 0.5;
    freq *= 2.03;
  }
  return sum / norm;
}

/**
 * Distância (em células) de cada célula até a mais próxima com `inside(v)` verdadeiro, pelo chanfro 3-4 em duas
 * passadas: aproximada, mas rápida o bastante para refazer a cada pincelada (1 milhão de células em poucos ms).
 */
export function distanceTo(f: Field, inside: (v: number) => boolean): Float32Array {
  const { w, h, data } = f;
  const INF = 1e9;
  const d = new Float32Array(w * h);
  for (let i = 0; i < d.length; i++) d[i] = inside(data[i]!) ? 0 : INF;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      let v = d[i]!;
      if (v === 0) continue;
      if (x > 0) v = Math.min(v, d[i - 1]! + 3);
      if (y > 0) {
        v = Math.min(v, d[i - w]! + 3);
        if (x > 0) v = Math.min(v, d[i - w - 1]! + 4);
        if (x < w - 1) v = Math.min(v, d[i - w + 1]! + 4);
      }
      d[i] = v;
    }
  for (let y = h - 1; y >= 0; y--)
    for (let x = w - 1; x >= 0; x--) {
      const i = y * w + x;
      let v = d[i]!;
      if (v === 0) continue;
      if (x < w - 1) v = Math.min(v, d[i + 1]! + 3);
      if (y < h - 1) {
        v = Math.min(v, d[i + w]! + 3);
        if (x < w - 1) v = Math.min(v, d[i + w + 1]! + 4);
        if (x > 0) v = Math.min(v, d[i + w - 1]! + 4);
      }
      d[i] = v;
    }
  for (let i = 0; i < d.length; i++) d[i] = d[i]! / 3;
  return d;
}

/** Distância com sinal até a costa: positiva no mar, negativa na terra (em células). */
export function coastDistance(land: Field): Float32Array {
  const toLand = distanceTo(land, (v) => v >= 0.5);
  const toSea = distanceTo(land, (v) => v < 0.5);
  const out = new Float32Array(toLand.length);
  for (let i = 0; i < out.length; i++) out[i] = toLand[i]! > 0 ? toLand[i]! : -toSea[i]!;
  return out;
}

export interface GeneratedWorld {
  land: Field;
  /** Pesos de cada bioma (0 a 1) nas células de terra. */
  biomes: Record<"floresta" | "deserto" | "neve" | "rocha", Field>;
  /** Montanhas e árvores para desenhar por cima (em frações da largura e da altura, 0 a 1). */
  mountains: Array<{ x: number; y: number; s: number }>;
  trees: Array<{ x: number; y: number; s: number }>;
  rivers: Array<Array<[number, number]>>;
}

/**
 * Um continente inteiro a partir de uma semente: terra por ruído com borda caindo para o mar, neve perto dos polos
 * e nas alturas, deserto numa faixa do meio, floresta em manchas, rocha nas cristas, e rios descendo das montanhas
 * até o mar pelo caminho mais curto até a costa.
 */
export function generateWorld(w: number, h: number, seed: string): GeneratedWorld {
  const n1 = noise2(`${seed}:terra`);
  const n2 = noise2(`${seed}:bioma`);
  const n3 = noise2(`${seed}:crista`);
  const rand = seededRandom(`${seed}:coisas`);
  const land = field(w, h);
  const height = field(w, h);
  const biomes = { floresta: field(w, h), deserto: field(w, h), neve: field(w, h), rocha: field(w, h) };
  const sx = 4 / w;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const nx = x / w - 0.5;
      const ny = y / h - 0.5;
      const edge = Math.max(Math.abs(nx) * 2, Math.abs(ny) * 2);
      const e = fbm(n1, x * sx, y * sx, 6) - edge * edge * 0.55;
      const isLand = e > 0.3 ? 1 : 0;
      land.data[i] = isLand;
      if (!isLand) continue;
      const ridge = 1 - Math.abs(fbm(n3, x * sx * 1.6, y * sx * 1.6, 4) * 2 - 1);
      const alt = Math.min(1, (e - 0.3) * 3 + ridge * ridge * 0.6);
      height.data[i] = alt;
      const lat = Math.abs(ny) * 2;
      const b = fbm(n2, x * sx * 1.3, y * sx * 1.3, 4);
      biomes.rocha.data[i] = Math.max(0, Math.min(1, (ridge - 0.78) * 7)) * Math.min(1, alt * 2);
      biomes.neve.data[i] = Math.max(0, Math.min(1, (lat - 0.72) * 6 + (alt - 0.85) * 5));
      // Deserto perto do equador, sumindo aos poucos (sem linha reta onde a faixa acaba).
      biomes.deserto.data[i] = Math.max(0, Math.min(1, (b - 0.56) * 8)) * Math.max(0, Math.min(1, (0.45 + (n1(x * sx * 3, y * sx * 3) - 0.5) * 0.35 - lat) * 5)) * (1 - biomes.neve.data[i]!);
      biomes.floresta.data[i] = Math.max(0, Math.min(1, (0.5 - b) * 7)) * (1 - biomes.rocha.data[i]!) * (1 - biomes.neve.data[i]!);
    }

  const mountains: GeneratedWorld["mountains"] = [];
  const trees: GeneratedWorld["trees"] = [];
  for (let k = 0; k < w * h * 0.06; k++) {
    const x = Math.floor(rand() * w);
    const y = Math.floor(rand() * h);
    const i = y * w + x;
    if (biomes.rocha.data[i]! > 0.35 && rand() < 0.3) mountains.push({ x: x / w, y: y / h, s: 0.6 + rand() * 0.6 });
    else if (biomes.floresta.data[i]! > 0.5 && rand() < 0.35) trees.push({ x: x / w, y: y / h, s: 0.6 + rand() * 0.5 });
  }

  // Rios: de pontos altos, sempre para o vizinho mais perto do mar (com um zigue-zague de ruído), até a costa.
  const toSea = distanceTo(land, (v) => v < 0.5);
  const rivers: GeneratedWorld["rivers"] = [];
  const starts = mountains.filter(() => rand() < 0.15).slice(0, 6);
  for (const m of starts) {
    let x = Math.round(m.x * w);
    let y = Math.round(m.y * h);
    const path: Array<[number, number]> = [[x / w, y / h]];
    for (let step = 0; step < w; step++) {
      let best = toSea[y * w + x]!;
      let bx = x;
      let by = y;
      for (const [dx, dy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
        [1, 1],
        [-1, -1],
        [1, -1],
        [-1, 1],
      ] as const) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const v = toSea[ny * w + nx]! + (n2(nx * 0.15, ny * 0.15) - 0.5) * 1.2;
        if (v < best) [best, bx, by] = [v, nx, ny];
      }
      if (bx === x && by === y) break;
      [x, y] = [bx, by];
      if (step % 3 === 0) path.push([x / w, y / h]);
      if (land.data[y * w + x]! < 0.5) break;
    }
    path.push([x / w, y / h]);
    if (path.length > 6) rivers.push(path);
  }
  return { land, biomes, mountains, trees, rivers };
}
