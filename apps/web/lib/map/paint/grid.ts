// A grade do editor de mapas: o tipo (quadrada, hexágonos de ponta em cima ou de lado em cima, ou nenhuma), o
// tamanho de cada casa em metros, e onde ela começa. Sem desenho: as linhas saem como segmentos (o editor desenha)
// e o encaixe de pontos (as construções, a área da imagem) usa snapPoint().
//
// O mapa em si não muda com a grade: a unidade do editor continua sendo o quadrado de 1,5 m (CELL pixels). A grade
// é uma régua por cima. Ao usar o mapa como cena, a Mesa recebe tudo medido na grade escolhida.

import type { Pt } from "./outline";

export type GridKind = "quadrada" | "hexPonta" | "hexLado" | "nenhuma";

export interface GridConfig {
  kind: GridKind;
  /**
   * O tamanho de uma casa da grade, em metros: o lado do quadrado ou, no hexágono, a distância entre os centros de
   * dois vizinhos (de lado a lado).
   */
  size: number;
  /**
   * Onde passa uma linha da grade (o canto de uma casa), em quadrados do mapa. Começa em 0; quando o mapa cresce para
   * cima ou para a esquerda, anda junto com o conteúdo (a grade não "escorrega" por baixo das casas).
   */
  ox: number;
  oy: number;
  /** Desenhar a grade na imagem baixada (e na que vai para a Mesa). */
  inImage?: boolean;
}

export const GRID_DEFAULT: GridConfig = { kind: "quadrada", size: 1.5, ox: 0, oy: 0 };
export const GRID_MIN_M = 0.5;
export const GRID_MAX_M = 15;

/** Metros por quadrado do mapa. */
const M = 1.5;

/** O passo da grade em quadrados do mapa (1 = a grade padrão de 1,5 m). */
export const gridStep = (g: GridConfig) => g.size / M;

/** Uma configuração de grade guardada (de qualquer versão), corrigida para valores que valem. */
export function normalizeGrid(raw: unknown): GridConfig {
  const r = (raw && typeof raw === "object" ? raw : {}) as Partial<GridConfig>;
  const kind: GridKind = r.kind === "hexPonta" || r.kind === "hexLado" || r.kind === "nenhuma" ? r.kind : "quadrada";
  const size = typeof r.size === "number" && Number.isFinite(r.size) ? Math.min(GRID_MAX_M, Math.max(GRID_MIN_M, r.size)) : M;
  const step = size / M;
  const wrap = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? ((v % step) + step) % step : 0);
  return { kind, size, ox: wrap(r.ox), oy: wrap(r.oy), ...(r.inImage ? { inImage: true } : {}) };
}

/** A grade depois de o mapa crescer `left` quadrados à esquerda e `top` em cima (a origem anda junto). */
export function shiftGrid(g: GridConfig, left: number, top: number): GridConfig {
  const step = gridStep(g);
  return { ...g, ox: (((g.ox + left) % step) + step) % step, oy: (((g.oy + top) % step) + step) % step };
}

/**
 * O encaixe de um ponto (em quadrados): "grade", nas linhas da grade quadrada (no hexágono, numa rede de meio
 * passo, que é onde as construções costumam alinhar); "meia", no meio passo; "livre", onde está.
 */
export type Snap = "grade" | "meia" | "livre";
export function snapPoint(g: GridConfig, q: Pt, snap: Snap): Pt {
  if (snap === "livre") return [round4(q[0]), round4(q[1])];
  const base = gridStep(g);
  const hex = g.kind === "hexPonta" || g.kind === "hexLado";
  const step = snap === "meia" || hex ? base / 2 : base;
  return [round4(g.ox + Math.round((q[0] - g.ox) / step) * step), round4(g.oy + Math.round((q[1] - g.oy) / step) * step)];
}

const round4 = (v: number) => Math.round(v * 10000) / 10000;

/**
 * As linhas da grade dentro de um retângulo de `w` × `h` quadrados (as que passam um pouco da borda o desenho
 * recorta). Hexágono: três lados de cada um (os outros três são de um vizinho), sem linha repetida.
 */
export function gridLines(g: GridConfig, w: number, h: number): Array<[Pt, Pt]> {
  const step = gridStep(g);
  const out: Array<[Pt, Pt]> = [];
  if (g.kind === "nenhuma" || step <= 0) return out;
  if (g.kind === "quadrada") {
    for (let x = g.ox; x <= w + 1e-9; x += step) out.push([[x, 0], [x, h]]);
    for (let y = g.oy; y <= h + 1e-9; y += step) out.push([[0, y], [w, y]]);
    return out;
  }
  // O hexágono de lado em cima é o de ponta em cima espelhado na diagonal (x ↔ y).
  const flat = g.kind === "hexLado";
  const [W, H, ox, oy] = flat ? [h, w, g.oy, g.ox] : [w, h, g.ox, g.oy];
  const R = step / Math.sqrt(3);
  const rowH = step * (Math.sqrt(3) / 2);
  const corner = (cx: number, cy: number, deg: number): Pt => [cx + R * Math.cos((deg * Math.PI) / 180), cy + R * Math.sin((deg * Math.PI) / 180)];
  // A origem é o canto de cima à esquerda de uma casa: o centro dela fica meio passo para dentro.
  const c0x = ox + step / 2;
  const c0y = oy + R;
  const r0 = Math.floor((0 - c0y) / rowH) - 1;
  const r1 = Math.ceil((H - c0y) / rowH) + 1;
  for (let r = r0; r <= r1; r++) {
    const cy = c0y + r * rowH;
    const shift = ((r % 2) + 2) % 2 ? step / 2 : 0;
    const q0 = Math.floor((0 - c0x - shift) / step) - 1;
    const q1 = Math.ceil((W - c0x - shift) / step) + 1;
    for (let q = q0; q <= q1; q++) {
      const cx = c0x + shift + q * step;
      // A metade da direita: de cima (−90°) até embaixo (90°).
      const v = [-90, -30, 30, 90].map((d) => corner(cx, cy, d));
      for (let k = 0; k < 3; k++) out.push([v[k]!, v[k + 1]!]);
    }
  }
  return flat ? out.map(([a, b]) => [[a[1], a[0]], [b[1], b[0]]] as [Pt, Pt]) : out;
}
