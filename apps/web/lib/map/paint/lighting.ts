// A luz que respeita paredes e alturas, só a conta (sem desenho). Usada pelo editor de mapas e, no futuro, pela
// visão dinâmica da Mesa (é a mesma pergunta: "o que dá para ver daqui?").
//
// Regras:
// - Cada luz tem uma altura (metros). Paredes, porta fechada e objetos MAIS ALTOS que a luz bloqueiam; o que é mais
//   baixo, a luz passa por cima. Janela e porta aberta deixam passar.
// - O topo de um objeto só é iluminado por luzes mais altas que ele (a lamparina no chão ilumina em volta da carroça,
//   não a carroça).

/** Um segmento que bloqueia a luz: [x1, y1, x2, y2]. */
export type Segment = [number, number, number, number];

/** Onde um raio (de (ox, oy) na direção (dx, dy)) bate num segmento: a distância (t), ou null se não bate. */
function hit(ox: number, oy: number, dx: number, dy: number, s: Segment): number | null {
  const [x1, y1, x2, y2] = s;
  const sx = x2 - x1;
  const sy = y2 - y1;
  const den = dx * sy - dy * sx;
  if (Math.abs(den) < 1e-12) return null;
  const t = ((x1 - ox) * sy - (y1 - oy) * sx) / den;
  const u = ((x1 - ox) * dy - (y1 - oy) * dx) / den;
  return t >= 0 && u >= -1e-9 && u <= 1 + 1e-9 ? t : null;
}

/**
 * O polígono iluminado por uma luz em (lx, ly) de alcance `radius`, cortado pelos segmentos. Devolve os pontos
 * (x, y, x, y…) em volta da luz. A conta clássica: um raio para cada ponta de segmento (e um pouquinho para cada
 * lado), parando no primeiro obstáculo; ligando as pontas na ordem do ângulo sai a área que a luz alcança.
 */
export function visibilityPolygon(lx: number, ly: number, radius: number, segments: Segment[]): number[] {
  const r = radius;
  // A caixa do alcance também é obstáculo (os raios param nela).
  const box: Segment[] = [
    [lx - r, ly - r, lx + r, ly - r],
    [lx + r, ly - r, lx + r, ly + r],
    [lx + r, ly + r, lx - r, ly + r],
    [lx - r, ly + r, lx - r, ly - r],
  ];
  const near = segments.filter(([x1, y1, x2, y2]) => Math.min(x1, x2) <= lx + r && Math.max(x1, x2) >= lx - r && Math.min(y1, y2) <= ly + r && Math.max(y1, y2) >= ly - r);
  const all = [...near, ...box];
  const angles: number[] = [];
  for (const [x1, y1, x2, y2] of all)
    for (const [px, py] of [
      [x1, y1],
      [x2, y2],
    ]) {
      const a = Math.atan2(py! - ly, px! - lx);
      angles.push(a - 1e-4, a, a + 1e-4);
    }
  angles.sort((a, b) => a - b);
  const out: number[] = [];
  for (const a of angles) {
    const dx = Math.cos(a);
    const dy = Math.sin(a);
    let best = Infinity;
    for (const s of all) {
      const t = hit(lx, ly, dx, dy, s);
      if (t !== null && t < best) best = t;
    }
    if (best === Infinity) continue;
    out.push(lx + dx * best, ly + dy * best);
  }
  return out;
}

/** Um ponto está dentro de um polígono (pontos x, y, x, y…)? Pelo número de cruzamentos de um raio horizontal. */
export function insidePolygon(px: number, py: number, poly: number[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 2; i < poly.length; j = i, i += 2) {
    const xi = poly[i]!;
    const yi = poly[i + 1]!;
    const xj = poly[j]!;
    const yj = poly[j + 1]!;
    if (yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** As bordas de um retângulo girado (centro, meia largura, meia altura, giro), como segmentos. */
export function boxSegments(cx: number, cy: number, hw: number, hh: number, rot: number): Segment[] {
  const c = Math.cos(rot);
  const s = Math.sin(rot);
  const p = [
    [-hw, -hh],
    [hw, -hh],
    [hw, hh],
    [-hw, hh],
  ].map(([x, y]) => [cx + x! * c - y! * s, cy + x! * s + y! * c] as const);
  return p.map((a, i) => {
    const b = p[(i + 1) % 4]!;
    return [a[0], a[1], b[0], b[1]] as Segment;
  });
}

/** Um círculo (tronco de árvore) como um octógono de segmentos. */
export function circleSegments(cx: number, cy: number, r: number): Segment[] {
  const n = 8;
  return Array.from({ length: n }, (_, i) => {
    const a0 = (i / n) * Math.PI * 2;
    const a1 = ((i + 1) / n) * Math.PI * 2;
    return [cx + Math.cos(a0) * r, cy + Math.sin(a0) * r, cx + Math.cos(a1) * r, cy + Math.sin(a1) * r] as Segment;
  });
}

/** O quanto uma luz chega num ponto (0 a 1): cheia no centro, sumindo até o alcance. */
export function falloff(dist: number, radius: number) {
  const d = dist / radius;
  return d >= 1 ? 0 : (1 - d) * (1 - d);
}
