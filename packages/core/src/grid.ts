/**
 * Detecção de grade em mapas que já vêm quadriculados. Recebe a imagem em tons de cinza (0–255) e procura o
 * período das linhas: soma a força das bordas por coluna (e por linha), calcula a autocorrelação do sinal e pega
 * o menor período com pico forte. O deslocamento é onde as linhas caem dentro desse período.
 */
export interface DetectedGrid {
  /** Lado do quadrado em pixels da imagem analisada. */
  cell: number;
  /** Deslocamento das linhas (0 a 1 do quadrado). */
  offsetX: number;
  offsetY: number;
  /** 0 a 1: quanto o sinal parece uma grade. */
  confidence: number;
}

function profile(gray: ArrayLike<number>, w: number, h: number, axis: "x" | "y"): Float64Array {
  const n = axis === "x" ? w : h;
  const out = new Float64Array(n);
  if (axis === "x") {
    for (let y = 0; y < h; y++) {
      const row = y * w;
      for (let x = 1; x < w; x++) out[x]! += Math.abs(gray[row + x]! - gray[row + x - 1]!);
    }
  } else {
    for (let y = 1; y < h; y++) {
      const row = y * w;
      const prev = row - w;
      for (let x = 0; x < w; x++) out[y]! += Math.abs(gray[row + x]! - gray[prev + x]!);
    }
  }
  // Tira a tendência (média móvel larga): sobra o que se repete.
  const win = Math.max(8, Math.round(n / 24));
  const smooth = new Float64Array(n);
  let acc = 0;
  for (let i = 0; i < n; i++) {
    acc += out[i]!;
    if (i >= win) acc -= out[i - win]!;
    smooth[i] = acc / Math.min(i + 1, win);
  }
  for (let i = 0; i < n; i++) out[i] = out[i]! - smooth[Math.min(n - 1, i + Math.floor(win / 2))]!;
  return out;
}

function autocorr(sig: Float64Array, minLag: number, maxLag: number): Float64Array {
  const n = sig.length;
  const r = new Float64Array(maxLag + 1);
  let zero = 0;
  for (let i = 0; i < n; i++) zero += sig[i]! * sig[i]!;
  if (zero <= 0) return r;
  for (let lag = minLag; lag <= maxLag; lag++) {
    let s = 0;
    for (let i = 0; i + lag < n; i++) s += sig[i]! * sig[i + lag]!;
    r[lag] = s / zero / ((n - lag) / n);
  }
  return r;
}

function bestPeriod(r: Float64Array, minLag: number, maxLag: number): { lag: number; score: number } {
  let top = 0;
  for (let l = minLag; l <= maxLag; l++) top = Math.max(top, r[l]!);
  if (top <= 0) return { lag: 0, score: 0 };
  // Menor período que é pico local e chega perto do maior (múltiplos do período também dão pico).
  for (let l = minLag + 1; l < maxLag; l++) {
    if (r[l]! >= r[l - 1]! && r[l]! >= r[l + 1]! && r[l]! >= top * 0.8) {
      // Refina com parábola entre os vizinhos.
      const a = r[l - 1]!, b = r[l]!, c = r[l + 1]!;
      const d = a - 2 * b + c;
      return { lag: d === 0 ? l : l + (0.5 * (a - c)) / d, score: b };
    }
  }
  return { lag: 0, score: 0 };
}

function phase(sig: Float64Array, period: number): number {
  const bins = Math.max(4, Math.round(period));
  const fold = new Float64Array(bins);
  for (let i = 0; i < sig.length; i++) fold[Math.floor(((i % period) / period) * bins) % bins]! += Math.max(0, sig[i]!);
  let at = 0;
  for (let i = 1; i < bins; i++) if (fold[i]! > fold[at]!) at = i;
  return (at + 0.5) / bins;
}

export function detectGrid(gray: ArrayLike<number>, w: number, h: number): DetectedGrid | null {
  if (w < 32 || h < 32) return null;
  const minLag = 6;
  const px = profile(gray, w, h, "x");
  const py = profile(gray, w, h, "y");
  const ax = bestPeriod(autocorr(px, minLag, Math.floor(w / 3)), minLag, Math.floor(w / 3));
  const ay = bestPeriod(autocorr(py, minLag, Math.floor(h / 3)), minLag, Math.floor(h / 3));
  // Quadrados: os dois eixos têm que concordar (com 6% de folga); senão vale o mais forte.
  let cell: number;
  let confidence: number;
  if (ax.lag && ay.lag && Math.abs(ax.lag - ay.lag) / Math.max(ax.lag, ay.lag) < 0.06) {
    cell = (ax.lag + ay.lag) / 2;
    confidence = Math.min(1, (ax.score + ay.score) / 2);
  } else {
    const best = ax.score >= ay.score ? ax : ay;
    cell = best.lag;
    confidence = Math.min(1, best.score) * 0.5;
  }
  if (!cell) return null;
  return { cell, offsetX: phase(px, cell), offsetY: phase(py, cell), confidence };
}
