// Caminhos do editor de mapas (estrada, cerca, rio, trilha): só a geometria, sem desenho. O traço que o mestre
// arrasta vira uma linha suave; a linha vira uma fita (dois lados) por onde a textura da faixa corre, repetindo no
// comprimento na proporção dela (a estrada não estica nem achata).

export type Pt = [number, number];

/**
 * Tira os pontos colados (o traço da mão tem dezenas por quadrado): fica um a cada `spacing` pixels, mais o último.
 */
export function resample(points: Pt[], spacing: number): Pt[] {
  if (points.length < 2) return points.slice();
  const out: Pt[] = [points[0]!];
  for (const p of points.slice(1)) {
    const last = out[out.length - 1]!;
    if (Math.hypot(p[0] - last[0], p[1] - last[1]) >= spacing) out.push(p);
  }
  const end = points[points.length - 1]!;
  if (out[out.length - 1] !== end) out.push(end);
  return out;
}

/**
 * Suaviza a linha (cortando os cantos, o método de Chaikin): cada volta troca cada segmento pelos pontos a 1/4 e 3/4
 * dele. As pontas ficam onde estão. Duas voltas já tiram o tremido da mão.
 */
export function smooth(points: Pt[], rounds = 2): Pt[] {
  let p = points;
  for (let r = 0; r < rounds && p.length > 2; r++) {
    const next: Pt[] = [p[0]!];
    for (let i = 0; i < p.length - 1; i++) {
      const [a, b] = [p[i]!, p[i + 1]!];
      next.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25], [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]);
    }
    next.push(p[p.length - 1]!);
    p = next;
  }
  return p;
}

/** O comprimento da linha. */
export function pathLength(points: Pt[]) {
  let total = 0;
  for (let i = 1; i < points.length; i++) total += Math.hypot(points[i]![0] - points[i - 1]![0], points[i]![1] - points[i - 1]![1]);
  return total;
}

/**
 * A fita ao longo da linha: dois vértices por ponto (um de cada lado, a `half` do centro, na perpendicular média dos
 * segmentos vizinhos), a coordenada `u` da textura andando com o comprimento (uma repetição a cada `repeat` pixels) e
 * `v` de 0 (um lado) a 1 (o outro). Pronta para uma malha (posições, coordenadas da textura, triângulos).
 */
export function ribbon(points: Pt[], half: number, repeat: number) {
  const n = points.length;
  const positions = new Float32Array(n * 4);
  const uvs = new Float32Array(n * 4);
  const indices: number[] = [];
  let along = 0;
  for (let i = 0; i < n; i++) {
    const p = points[i]!;
    const prev = points[Math.max(0, i - 1)]!;
    const next = points[Math.min(n - 1, i + 1)]!;
    if (i > 0) along += Math.hypot(p[0] - prev[0], p[1] - prev[1]);
    // A direção no ponto (do anterior ao próximo) e a perpendicular a ela.
    let dx = next[0] - prev[0];
    let dy = next[1] - prev[1];
    const len = Math.hypot(dx, dy) || 1;
    dx /= len;
    dy /= len;
    const [nx, ny] = [-dy, dx];
    positions.set([p[0] + nx * half, p[1] + ny * half, p[0] - nx * half, p[1] - ny * half], i * 4);
    const u = along / repeat;
    uvs.set([u, 0, u, 1], i * 4);
    if (i < n - 1) {
      const a = i * 2;
      indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }
  return { positions, uvs, indices: new Uint32Array(indices) };
}

/** A distância de um ponto até a linha (para apagar e selecionar caminhos). */
export function distanceToPath(points: Pt[], x: number, y: number) {
  let best = Infinity;
  for (let i = 0; i < points.length - 1; i++) {
    const [a, b] = [points[i]!, points[i + 1]!];
    const vx = b[0] - a[0];
    const vy = b[1] - a[1];
    const t = Math.max(0, Math.min(1, ((x - a[0]) * vx + (y - a[1]) * vy) / (vx * vx + vy * vy || 1)));
    best = Math.min(best, Math.hypot(a[0] + vx * t - x, a[1] + vy * t - y));
  }
  return points.length === 1 ? Math.hypot(points[0]![0] - x, points[0]![1] - y) : best;
}
