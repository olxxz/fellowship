// Geometria de contornos (polígonos e linhas quebradas), sem desenho: o que as construções do editor de mapas usam
// para existir em qualquer formato (retângulo, L, redonda, livre) e fora da grade.
//
// Convenções (valem para todo o arquivo):
// - Pontos em quadrados do mapa (1 quadrado = 1,5 m), x para a direita e y para BAIXO (como na tela).
// - Contorno fechado sempre no sentido horário na tela (área com sinal positiva, ver signedArea). Assim o "para
//   dentro" de cada lado é sempre o mesmo giro da direção do lado: inward(d) = (-d.y, d.x).
// - "Posição no perímetro" (s): a distância andada ao longo do contorno a partir do primeiro ponto. É como as portas
//   e janelas sabem onde ficam, mesmo numa parede curva (que é feita de vários lados).

export type Pt = [number, number];

const EPS = 1e-9;

/** Área com sinal (fórmula do laço). Positiva: sentido horário na tela (y para baixo). */
export function signedArea(pts: Pt[]): number {
  let a = 0;
  for (let i = 0; i < pts.length; i++) {
    const [x0, y0] = pts[i]!;
    const [x1, y1] = pts[(i + 1) % pts.length]!;
    a += x0 * y1 - x1 * y0;
  }
  return a / 2;
}

/**
 * Limpa um contorno: tira pontos repetidos e os que ficam no meio de uma reta (não mudam o formato, só atrapalham as
 * paredes e o telhado). Fechado: também põe no sentido horário.
 */
export function cleanOutline(pts: Pt[], closed: boolean): Pt[] {
  let out = pts.filter((p, i) => i === 0 || dist(p, pts[i - 1]!) > 1e-6);
  if (closed && out.length > 1 && dist(out[0]!, out[out.length - 1]!) <= 1e-6) out.pop();
  // Tira os pontos colineares (o meio de uma reta) até não sobrar nenhum.
  for (let changed = true; changed && out.length > (closed ? 3 : 2); ) {
    changed = false;
    for (let i = closed ? 0 : 1; i < (closed ? out.length : out.length - 1); i++) {
      const a = out[(i - 1 + out.length) % out.length]!;
      const b = out[i]!;
      const c = out[(i + 1) % out.length]!;
      const cr = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
      const dot = (b[0] - a[0]) * (c[0] - b[0]) + (b[1] - a[1]) * (c[1] - b[1]);
      // Reta (mesmo sentido) ou volta para trás (um espinho sem área): o ponto do meio sai.
      if (Math.abs(cr) < 1e-9 * Math.max(1, dist(a, c) ** 2)) {
        if (dot > 0 || closed) {
          out = out.filter((_, k) => k !== i);
          changed = true;
          break;
        }
      }
    }
  }
  if (closed && signedArea(out) < 0) out.reverse();
  return out;
}

export const dist = (a: Pt, b: Pt) => Math.hypot(b[0] - a[0], b[1] - a[1]);

/** Um lado do contorno: começo, fim, comprimento, direção (unitária), o "para dentro" e onde começa no perímetro. */
export interface Edge {
  a: Pt;
  b: Pt;
  len: number;
  dir: Pt;
  /** Para dentro (num contorno fechado e horário). Numa linha aberta, só "um dos lados". */
  inward: Pt;
  /** A posição no perímetro onde o lado começa. */
  start: number;
}

/** Os lados, na ordem. Fechado: o último liga o último ponto ao primeiro. */
export function edgesOf(pts: Pt[], closed: boolean): Edge[] {
  const out: Edge[] = [];
  let s = 0;
  const n = closed ? pts.length : pts.length - 1;
  for (let i = 0; i < n; i++) {
    const a = pts[i]!;
    const b = pts[(i + 1) % pts.length]!;
    const len = dist(a, b);
    const dir: Pt = len > EPS ? [(b[0] - a[0]) / len, (b[1] - a[1]) / len] : [1, 0];
    out.push({ a, b, len, dir, inward: [-dir[1], dir[0]], start: s });
    s += len;
  }
  return out;
}

export function perimeter(pts: Pt[], closed: boolean): number {
  return edgesOf(pts, closed).reduce((t, e) => t + e.len, 0);
}

/** O ponto numa posição do perímetro, a direção do lado ali e qual lado é. Fechado: a posição dá a volta. */
export function pointAt(pts: Pt[], closed: boolean, s: number): { p: Pt; dir: Pt; edge: number } {
  const es = edgesOf(pts, closed);
  const total = es.reduce((t, e) => t + e.len, 0);
  let t = closed ? ((s % total) + total) % total : Math.max(0, Math.min(total, s));
  for (let i = 0; i < es.length; i++) {
    const e = es[i]!;
    if (t <= e.len || i === es.length - 1) {
      const k = Math.min(t, e.len);
      return { p: [e.a[0] + e.dir[0] * k, e.a[1] + e.dir[1] * k], dir: e.dir, edge: i };
    }
    t -= e.len;
  }
  return { p: pts[0]!, dir: [1, 0], edge: 0 };
}

/** O ponto do contorno mais perto de `q`: a posição no perímetro, a distância e o lado. */
export function project(pts: Pt[], closed: boolean, q: Pt): { s: number; dist: number; edge: number; p: Pt } {
  let best = { s: 0, dist: Infinity, edge: 0, p: pts[0]! };
  edgesOf(pts, closed).forEach((e, i) => {
    const k = Math.max(0, Math.min(e.len, (q[0] - e.a[0]) * e.dir[0] + (q[1] - e.a[1]) * e.dir[1]));
    const p: Pt = [e.a[0] + e.dir[0] * k, e.a[1] + e.dir[1] * k];
    const d = dist(p, q);
    if (d < best.dist) best = { s: e.start + k, dist: d, edge: i, p };
  });
  return best;
}

/** Se o ponto está dentro do contorno fechado (regra par-ímpar). */
export function contains(pts: Pt[], q: Pt): boolean {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i]!;
    const [xj, yj] = pts[j]!;
    if (yi > q[1] !== yj > q[1] && q[0] < ((xj - xi) * (q[1] - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** Se dois segmentos se cruzam (tocar conta). */
export function segmentsCross(a: Pt, b: Pt, c: Pt, d: Pt): boolean {
  const o = (p: Pt, q: Pt, r: Pt) => Math.sign((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]));
  const on = (p: Pt, q: Pt, r: Pt) => Math.min(p[0], r[0]) - EPS <= q[0] && q[0] <= Math.max(p[0], r[0]) + EPS && Math.min(p[1], r[1]) - EPS <= q[1] && q[1] <= Math.max(p[1], r[1]) + EPS;
  const o1 = o(a, b, c);
  const o2 = o(a, b, d);
  const o3 = o(c, d, a);
  const o4 = o(c, d, b);
  if (o1 !== o2 && o3 !== o4) return true;
  return (o1 === 0 && on(a, c, b)) || (o2 === 0 && on(a, d, b)) || (o3 === 0 && on(c, a, d)) || (o4 === 0 && on(c, b, d));
}

/**
 * Se dois contornos fechados se sobrepõem com área (encostar lado com lado não conta: duas casas geminadas não estão
 * uma em cima da outra). Testa o meio de cada lado e os pontos de um dentro do outro, e lados que se cruzam de fato.
 */
export function overlaps(a: Pt[], b: Pt[]): boolean {
  const ba = bounds(a);
  const bb = bounds(b);
  if (ba.x1 <= bb.x0 + 1e-6 || bb.x1 <= ba.x0 + 1e-6 || ba.y1 <= bb.y0 + 1e-6 || bb.y1 <= ba.y0 + 1e-6) return false;
  // Um ponto um pouquinho para dentro de cada canto e do meio de cada lado: se cair dentro do outro, sobrepõe.
  const probes = (p: Pt[]) =>
    edgesOf(p, true).flatMap((e) => {
      const inset = 1e-4;
      const mid: Pt = [(e.a[0] + e.b[0]) / 2 + e.inward[0] * inset, (e.a[1] + e.b[1]) / 2 + e.inward[1] * inset];
      const corner: Pt = [e.a[0] + (e.dir[0] + e.inward[0]) * inset, e.a[1] + (e.dir[1] + e.inward[1]) * inset];
      return [mid, corner];
    });
  if (probes(a).some((q) => contains(b, q)) || probes(b).some((q) => contains(a, q))) return true;
  // Cruzamento de verdade (um lado atravessa o outro, sem ser só encostar).
  for (const e of edgesOf(a, true))
    for (const f of edgesOf(b, true)) {
      const cr = e.dir[0] * f.dir[1] - e.dir[1] * f.dir[0];
      if (Math.abs(cr) < 1e-9) continue;
      if (segmentsCross(e.a, e.b, f.a, f.b)) {
        // O ponto de cruzamento não pode ser uma ponta de nenhum dos dois (aí é só encostar no canto).
        const t = ((f.a[0] - e.a[0]) * f.dir[1] - (f.a[1] - e.a[1]) * f.dir[0]) / cr;
        const u = ((f.a[0] - e.a[0]) * e.dir[1] - (f.a[1] - e.a[1]) * e.dir[0]) / cr;
        if (t > 1e-6 && t < e.len - 1e-6 && u > 1e-6 && u < f.len - 1e-6) return true;
      }
    }
  return false;
}

export function bounds(pts: Pt[]) {
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  return { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
}

/** O centro de massa da área (fechado). Para girar a construção em volta do meio dela. */
export function centroid(pts: Pt[]): Pt {
  const A = signedArea(pts);
  if (Math.abs(A) < EPS) {
    const b = bounds(pts);
    return [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2];
  }
  let cx = 0;
  let cy = 0;
  for (let i = 0; i < pts.length; i++) {
    const [x0, y0] = pts[i]!;
    const [x1, y1] = pts[(i + 1) % pts.length]!;
    const f = x0 * y1 - x1 * y0;
    cx += (x0 + x1) * f;
    cy += (y0 + y1) * f;
  }
  return [cx / (6 * A), cy / (6 * A)];
}

export const translate = (pts: Pt[], dx: number, dy: number): Pt[] => pts.map(([x, y]) => [x + dx, y + dy]);

/** Gira os pontos (em radianos, horário na tela) em volta de um centro. */
export function rotate(pts: Pt[], angle: number, [cx, cy]: Pt): Pt[] {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  return pts.map(([x, y]) => [round6(cx + (x - cx) * c - (y - cy) * s), round6(cy + (x - cx) * s + (y - cy) * c)]);
}

/** Arredonda para 6 casas: os pontos guardados não acumulam sujeira de conta (0,30000000000000004). */
export const round6 = (v: number) => Math.round(v * 1e6) / 1e6;

/**
 * O contorno fechado empurrado para fora (d > 0) ou para dentro (d < 0), lado a lado, com as quinas em ponta (o
 * beiral do telhado, a mureta da laje). Quina muito fechada: a ponta é limitada (não vira uma agulha).
 */
export function offsetOutline(pts: Pt[], d: number): Pt[] {
  const es = edgesOf(pts, true);
  return pts.map((p, i) => {
    const prev = es[(i - 1 + es.length) % es.length]!;
    const next = es[i]!;
    // O deslocamento de cada lado é pelo "para dentro" ao contrário (para fora).
    const n1: Pt = [-prev.inward[0], -prev.inward[1]];
    const n2: Pt = [-next.inward[0], -next.inward[1]];
    const bx = n1[0] + n2[0];
    const by = n1[1] + n2[1];
    const bl = Math.hypot(bx, by);
    if (bl < 1e-6) return [p[0] + n2[0] * d, p[1] + n2[1] * d];
    // Na bissetriz, a distância que mantém cada lado a `d` do original: d / cos(meio ângulo), limitada a 4×.
    const cosHalf = (bx / bl) * n2[0] + (by / bl) * n2[1];
    const k = d / Math.max(0.25, cosHalf);
    return [p[0] + (bx / bl) * k, p[1] + (by / bl) * k];
  });
}

/**
 * A linha deslocada para o lado (d > 0: para a "esquerda" do sentido da linha, que no contorno horário é para
 * dentro), com as quinas em ponta (limitada). As pontas de uma linha aberta saem retas.
 */
export function offsetLine(points: Pt[], loop: boolean, d: number): Pt[] {
  const n = points.length;
  const normal = (a: Pt, b: Pt): Pt => {
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [-(b[1] - a[1]) / l, (b[0] - a[0]) / l];
  };
  return points.map((p, i) => {
    const hasPrev = loop || i > 0;
    const hasNext = loop || i < n - 1;
    const n0 = hasPrev ? normal(points[(i - 1 + n) % n]!, p) : null;
    const n1 = hasNext ? normal(p, points[(i + 1) % n]!) : null;
    if (!n0 || !n1) {
      const m = (n0 ?? n1)!;
      return [p[0] + m[0] * d, p[1] + m[1] * d];
    }
    const bx = n0[0] + n1[0];
    const by = n0[1] + n1[1];
    const bl = Math.hypot(bx, by);
    if (bl < 1e-6) return [p[0] + n1[0] * d, p[1] + n1[1] * d];
    const cosHalf = (bx / bl) * n1[0] + (by / bl) * n1[1];
    const k = d / Math.max(0.3, cosHalf);
    return [p[0] + (bx / bl) * k, p[1] + (by / bl) * k];
  });
}

// ───────────────────────── Formatos prontos ─────────────────────────
// Todos recebem a caixa arrastada (dois cantos) e devolvem o contorno fechado, horário.

export function rectShape(x0: number, y0: number, x1: number, y1: number): Pt[] {
  return [
    [x0, y0],
    [x1, y0],
    [x1, y1],
    [x0, y1],
  ];
}

/**
 * O L: a caixa sem o canto de cima à direita. `arm` é a largura dos braços (sem: metade do lado menor, arredondada
 * para cima no passo da grade, se houver).
 */
export function lShape(x0: number, y0: number, x1: number, y1: number, arm?: number): Pt[] {
  const w = x1 - x0;
  const h = y1 - y0;
  const a = Math.min(arm ?? Math.min(w, h) / 2, w - 1e-3, h - 1e-3);
  return [
    [x0, y0],
    [x0 + a, y0],
    [x0 + a, y1 - a],
    [x1, y1 - a],
    [x1, y1],
    [x0, y1],
  ];
}

/**
 * A redonda (elipse dentro da caixa), feita de lados retos. Quantos: o bastante para parecer curva (um lado a cada
 * ~0,5 quadrado), entre 12 e 48 (o telhado aguenta até MAX_EDGES lados).
 */
export function ellipseShape(x0: number, y0: number, x1: number, y1: number): Pt[] {
  const rx = (x1 - x0) / 2;
  const ry = (y1 - y0) / 2;
  const cx = x0 + rx;
  const cy = y0 + ry;
  const around = Math.PI * (3 * (rx + ry) - Math.sqrt((3 * rx + ry) * (rx + 3 * ry)));
  const n = Math.max(12, Math.min(48, Math.round(around / 0.5 / 4) * 4));
  const out: Pt[] = [];
  // Começa em cima (ângulo -90°) e anda no sentido horário da tela.
  for (let i = 0; i < n; i++) {
    const t = -Math.PI / 2 + (i / n) * Math.PI * 2;
    out.push([round6(cx + rx * Math.cos(t)), round6(cy + ry * Math.sin(t))]);
  }
  return out;
}

/** O oitavado: a caixa com os quatro cantos cortados (as torres de canto dos castelos). */
export function octagonShape(x0: number, y0: number, x1: number, y1: number): Pt[] {
  const c = Math.min(x1 - x0, y1 - y0) * (1 - Math.SQRT1_2);
  return [
    [x0 + c, y0],
    [x1 - c, y0],
    [x1, y0 + c],
    [x1, y1 - c],
    [x1 - c, y1],
    [x0 + c, y1],
    [x0, y1 - c],
    [x0, y0 + c],
  ].map(([x, y]) => [round6(x!), round6(y!)]);
}

// ───────────────────────── O telhado ─────────────────────────
//
// O telhado de águas iguais de qualquer contorno: a altura num ponto é a distância até o lado "dono" daquele ponto
// (vezes a inclinação). Cada lado só é dono da faixa entre as bissetrizes das suas duas quinas (a "cunha" do lado);
// entre os lados cuja cunha cobre o ponto, vence o mais perto. É exato para contornos convexos (retângulo, redonda,
// oitavado), para L, T e U; em formatos muito recortados pode aparecer uma emenda (é uma aproximação do "esqueleto
// reto", que daria o telhado perfeito com muito mais conta). A mesma conta roda no shader (roofShader.ts) para o
// desenho e aqui para a altura (luz e sombra) e os testes.

/** Até quantos lados o telhado desenha (o shader tem esse tamanho fixo). */
export const MAX_EDGES = 64;

export interface RoofEdge {
  a: Pt;
  b: Pt;
  /** Para dentro, unitário. */
  n: Pt;
  dir: Pt;
  /** As linhas que limitam a cunha nas quinas a e b (direção, para dentro). */
  ba: Pt;
  bb: Pt;
  /** Empena (duas águas): o lado não tem água; a parede sobe até a cumeeira. */
  gable: boolean;
}

/**
 * Os lados do telhado. `gables`: os lados que são empena (o telhado não desce para eles). A cunha do vizinho de uma
 * empena vai até a linha da empena (em vez da bissetriz), para a água cobrir até a ponta.
 */
export function roofEdges(pts: Pt[], gables: ReadonlySet<number> = new Set()): RoofEdge[] {
  const es = edgesOf(pts, true);
  const m = es.length;
  const bis = (i: number): Pt => {
    // A bissetriz na quina i (entre o lado i-1 e o lado i): a soma dos "para dentro".
    const p = es[(i - 1 + m) % m]!.inward;
    const q = es[i]!.inward;
    const x = p[0] + q[0];
    const y = p[1] + q[1];
    const l = Math.hypot(x, y) || 1;
    return [x / l, y / l];
  };
  return es.map((e, i) => {
    const prev = (i - 1 + m) % m;
    const next = (i + 1) % m;
    // Vizinho de empena: a cunha vai até a linha da empena (direção da empena, saindo da quina para dentro dela).
    const ba: Pt = gables.has(prev) ? [-es[prev]!.dir[0], -es[prev]!.dir[1]] : bis(i);
    const bb: Pt = gables.has(next) ? es[next]!.dir : bis(next);
    return { a: e.a, b: e.b, n: e.inward, dir: e.dir, ba, bb, gable: gables.has(i) };
  });
}

const cross = (u: Pt, v: Pt) => u[0] * v[1] - u[1] * v[0];

/**
 * A "profundidade" do telhado num ponto (em quadrados; a altura é isso vezes a tangente da inclinação), o lado dono
 * e a segunda menor distância (onde as duas quase empatam é uma quina do telhado: espigão, cumeeira ou rincão).
 */
export function roofDepth(edges: RoofEdge[], q: Pt): { depth: number; edge: number; second: number } {
  let best = Infinity;
  let second = Infinity;
  let edge = -1;
  for (let i = 0; i < edges.length; i++) {
    const e = edges[i]!;
    if (e.gable) continue;
    const d = (q[0] - e.a[0]) * e.n[0] + (q[1] - e.a[1]) * e.n[1];
    if (d < -1e-6) continue;
    // Dentro da cunha: do lado certo da linha da quina a e da linha da quina b.
    const pa: Pt = [q[0] - e.a[0], q[1] - e.a[1]];
    const pb: Pt = [q[0] - e.b[0], q[1] - e.b[1]];
    if (cross(e.ba, pa) * cross(e.ba, e.dir) < -1e-9) continue;
    if (cross(e.bb, pb) * cross(e.bb, [-e.dir[0], -e.dir[1]]) < -1e-9) continue;
    if (d < best) {
      second = best;
      best = d;
      edge = i;
    } else if (d < second) second = d;
  }
  return { depth: edge < 0 ? 0 : best, edge, second };
}

/** A maior profundidade do telhado (a cumeeira), por amostragem fina dentro do contorno. */
export function maxRoofDepth(pts: Pt[], gables?: ReadonlySet<number>): number {
  const edges = roofEdges(pts, gables);
  const b = bounds(pts);
  const N = 40;
  let max = 0;
  for (let i = 0; i <= N; i++)
    for (let j = 0; j <= N; j++) {
      const q: Pt = [b.x0 + ((b.x1 - b.x0) * i) / N, b.y0 + ((b.y1 - b.y0) * j) / N];
      if (contains(pts, q)) max = Math.max(max, roofDepth(edges, q).depth);
    }
  return max;
}

/** Se o contorno é um retângulo (quatro quinas retas), e quais são os dois lados curtos (as empenas das duas águas). */
export function rectangleEnds(pts: Pt[]): [number, number] | null {
  if (pts.length !== 4) return null;
  const es = edgesOf(pts, true);
  for (let i = 0; i < 4; i++) {
    const d = es[i]!.dir;
    const n = es[(i + 1) % 4]!.dir;
    if (Math.abs(d[0] * n[0] + d[1] * n[1]) > 1e-6) return null;
  }
  return es[0]!.len <= es[1]!.len ? [0, 2] : [1, 3];
}
