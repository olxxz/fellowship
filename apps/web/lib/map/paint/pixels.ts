// Ajustes de imagem do editor de mapas, feitos ao carregar cada asset (vale para os nossos e, um dia, para os que
// alguém subir). Funções puras sobre pixels RGBA: rodam no navegador (com o ImageData do canvas) e nos testes.

/** Uma imagem em memória: o formato do ImageData do canvas (4 bytes por pixel: R, G, B, A). */
export interface Pixels {
  width: number;
  height: number;
  data: Uint8ClampedArray;
}

const smoothstep = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/**
 * Deixa uma textura emendável: repetida lado a lado, não aparece costura.
 *
 * Como, em duas etapas (primeiro na horizontal, depois na vertical): a imagem deslocada pela metade (a borda vira o
 * meio) não tem costura nas bordas, mas tem uma no meio; a original é o contrário. Misturando as duas (a original no
 * centro, a deslocada perto das bordas), some a costura dos dois lados. Uma direção por vez: misturar as duas
 * direções de uma vez deixava a costura do meio aparecendo perto das bordas de cima e de baixo.
 * A textura e o mapa de altura dela passam pela mesma conta e continuam alinhados.
 */
export function makeTileable(img: Pixels): Pixels {
  return blendAxis(blendAxis(img, "x"), "y");
}

/** Emendável só na horizontal (para faixas: topo de parede, estrada, margem de rio). */
export function makeTileableX(img: Pixels): Pixels {
  return blendAxis(img, "x");
}

function blendAxis(img: Pixels, axis: "x" | "y"): Pixels {
  const { width: w, height: h, data } = img;
  const out = new Uint8ClampedArray(data.length);
  const n = axis === "x" ? w : h;
  const half = n / 2;
  const shift = Math.floor(half);
  // Peso da original em cada coluna (ou linha): 1 no meio, 0 na borda.
  const weight = Array.from({ length: n }, (_, i) => 1 - smoothstep(0.4, 1, Math.abs(i + 0.5 - half) / half));
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const k = weight[axis === "x" ? x : y]!;
      const ox = axis === "x" ? (x + shift) % w : x;
      const oy = axis === "y" ? (y + shift) % h : y;
      const i = (y * w + x) * 4;
      const j = (oy * w + ox) * 4;
      for (let c = 0; c < 4; c++) out[i + c] = Math.round(data[i + c]! * k + data[j + c]! * (1 - k));
    }
  return { width: w, height: h, data: out };
}

/**
 * Quanto a costura aparece: a diferença média entre a última e a primeira coluna (e linha), dividida pela diferença
 * média entre colunas vizinhas. Perto de 1: emenda invisível. Acima de 2: dá para ver a costura.
 */
export function seamScore(img: Pixels): number {
  const { width: w, height: h, data } = img;
  const px = (x: number, y: number, c: number) => data[(y * w + x) * 4 + c]!;
  let inner = 0;
  let n = 0;
  let seam = 0;
  let m = 0;
  for (let y = 0; y < h; y++)
    for (let c = 0; c < 3; c++) {
      for (let x = 1; x < w; x++, n++) inner += Math.abs(px(x, y, c) - px(x - 1, y, c));
      seam += Math.abs(px(0, y, c) - px(w - 1, y, c));
      m++;
    }
  for (let x = 0; x < w; x++)
    for (let c = 0; c < 3; c++) {
      seam += Math.abs(px(x, 0, c) - px(x, h - 1, c));
      m++;
    }
  return seam / m / Math.max(1e-6, inner / n);
}

/**
 * Tira a "poeira" de um recorte: os pontinhos soltos em volta do objeto que o gerador de imagens deixa.
 * Some todo pedaço visível (alfa > 16) menor que `minArea` pixels; o objeto e as partes grandes ficam.
 */
export function cleanAlpha(img: Pixels, minArea: number): Pixels {
  const { width: w, height: h } = img;
  const data = new Uint8ClampedArray(img.data);
  const seen = new Uint8Array(w * h);
  const stack: number[] = [];
  const piece: number[] = [];
  for (let start = 0; start < w * h; start++) {
    if (seen[start] || data[start * 4 + 3]! <= 16) continue;
    // Junta o pedaço inteiro (vizinhos de lado, cima e baixo).
    piece.length = 0;
    stack.push(start);
    seen[start] = 1;
    while (stack.length) {
      const p = stack.pop()!;
      piece.push(p);
      const x = p % w;
      const y = (p - x) / w;
      const near = [x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1, y > 0 ? p - w : -1, y < h - 1 ? p + w : -1];
      for (const q of near) {
        if (q < 0 || seen[q] || data[q * 4 + 3]! <= 16) continue;
        seen[q] = 1;
        stack.push(q);
      }
    }
    if (piece.length < minArea) for (const p of piece) data[p * 4 + 3] = 0;
  }
  return { width: w, height: h, data };
}

/** Números "aleatórios" que se repetem pela semente: o mesmo mapa sai igual em toda tela. */
export function seeded(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    // xorshift32
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return (s >>> 0) / 4294967296;
  };
}

/**
 * Pontos espalhados num círculo sem amontoar (cada um a pelo menos `gap` dos outros e dos que já existem): é o que
 * o pincel de árvores e de detalhes usa. `tries` tentativas por ponto; para quando não cabe mais.
 */
export function scatterInCircle(opts: { x: number; y: number; r: number; gap: number; max: number; existing: Array<{ x: number; y: number }>; rand: () => number; tries?: number }) {
  const { x, y, r, gap, max, existing, rand, tries = 12 } = opts;
  const placed: Array<{ x: number; y: number }> = [];
  const near = existing.filter((p) => Math.hypot(p.x - x, p.y - y) < r + gap);
  const free = (px: number, py: number) => near.every((p) => Math.hypot(p.x - px, p.y - py) >= gap) && placed.every((p) => Math.hypot(p.x - px, p.y - py) >= gap);
  for (let k = 0; k < max * tries && placed.length < max; k++) {
    const a = rand() * Math.PI * 2;
    const d = Math.sqrt(rand()) * r;
    const px = x + Math.cos(a) * d;
    const py = y + Math.sin(a) * d;
    if (free(px, py)) placed.push({ x: px, y: py });
  }
  return placed;
}

/**
 * A versão "neutra" de uma textura, para receber qualquer cor: tons de cinza claros (a média fica perto de 85% de
 * branco) com o contraste original. Multiplicada por uma cor, vira madeira azul, pedra preta, palha verde.
 */
export function neutralize(img: Pixels): Pixels {
  const { data } = img;
  const out = new Uint8ClampedArray(data.length);
  let sum = 0;
  let n = 0;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3]! < 16) continue;
    sum += 0.3 * data[i]! + 0.59 * data[i + 1]! + 0.11 * data[i + 2]!;
    n++;
  }
  const k = n ? (0.85 * 255) / (sum / n) : 1;
  for (let i = 0; i < data.length; i += 4) {
    const l = (0.3 * data[i]! + 0.59 * data[i + 1]! + 0.11 * data[i + 2]!) * k;
    out[i] = out[i + 1] = out[i + 2] = l;
    out[i + 3] = data[i + 3]!;
  }
  return { width: img.width, height: img.height, data: out };
}

/**
 * Leva a média de um mapa de altura (canal vermelho, em tons de cinza) para `target`, mantendo o contraste. Cada
 * gerador pinta o mapa num nível: a areia clara inteira (média 178) ganhava da grama (100) em toda mistura por
 * altura e tomava a ilha. Com todos na mesma média, quem decide a mistura é o desenho (pedra alta, fresta baixa).
 */
export function levelHeight(img: Pixels, target = 115): Pixels {
  let sum = 0;
  for (let i = 0; i < img.data.length; i += 4) sum += img.data[i]!;
  const shift = target - sum / (img.data.length / 4);
  const out = new Uint8ClampedArray(img.data);
  for (let i = 0; i < out.length; i += 4) out[i] = out[i + 1] = out[i + 2] = img.data[i]! + shift;
  return { width: img.width, height: img.height, data: out };
}

/**
 * Corta as linhas quase vazias de cima e de baixo de uma faixa (o topo de parede que veio com margem transparente):
 * fica só a parte onde pelo menos metade da linha é visível.
 */
export function trimRows(img: Pixels): Pixels {
  const full = (y: number) => {
    let n = 0;
    for (let x = 0; x < img.width; x++) if (img.data[(y * img.width + x) * 4 + 3]! > 128) n++;
    return n >= img.width / 2;
  };
  let top = 0;
  let bottom = img.height - 1;
  while (top < bottom && !full(top)) top++;
  while (bottom > top && !full(bottom)) bottom--;
  const h = bottom - top + 1;
  if (h === img.height) return img;
  return { width: img.width, height: h, data: img.data.slice(top * img.width * 4, (bottom + 1) * img.width * 4) };
}
