// Carregar imagens do servidor como pixels (para os ajustes de lib/map/paint/pixels.ts) e criar canvases.

import type { Pixels } from "@/lib/map/paint/pixels";

export const canvas = (w: number, h: number) => {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c;
};

/** Lê os pixels de uma imagem do servidor (sem mexer na transparência). */
export async function loadPixels(url: string): Promise<Pixels> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Não carregou ${url}`);
  const bmp = await createImageBitmap(await res.blob(), { premultiplyAlpha: "none", colorSpaceConversion: "none" });
  const c = canvas(bmp.width, bmp.height);
  const ctx = c.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(bmp, 0, 0);
  const d = ctx.getImageData(0, 0, bmp.width, bmp.height);
  bmp.close();
  return { width: d.width, height: d.height, data: d.data };
}


/** Pixels num canvas (para virar textura). */
export function toCanvas(p: Pixels) {
  const c = canvas(p.width, p.height);
  c.getContext("2d")!.putImageData(new ImageData(new Uint8ClampedArray(p.data), p.width, p.height), 0, 0);
  return c;
}

/**
 * Uma chama vista de cima, desenhada por código: um borrão irregular com línguas de fogo para fora, em três camadas
 * (borda na cor da luz mais escura, meio na cor da luz, miolo quase branco) e um contorno fino escuro. `seed` muda o
 * formato; o editor anima girando e pulsando.
 */
export function drawFlame(size: number, color: number, seed: number) {
  const c = canvas(size, size);
  const ctx = c.getContext("2d")!;
  const r0 = size * 0.46;
  const cx = size / 2;
  let s = seed * 9301 + 49297;
  const rand = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
  const tongues = Array.from({ length: 9 }, () => 0.6 + rand() * 0.45);
  const shape = (scale: number) => {
    ctx.beginPath();
    const n = 90;
    for (let i = 0; i <= n; i++) {
      const a = (i / n) * Math.PI * 2;
      const t = (a / (Math.PI * 2)) * tongues.length;
      const k = Math.floor(t);
      const f = t - k;
      // Cada língua sobe pontuda e desce: o contorno fica "espinhudo" como fogo.
      const peak = tongues[k % tongues.length]!;
      const r = r0 * scale * (0.55 + (peak - 0.55) * Math.pow(Math.sin(f * Math.PI), 2.5));
      const x = cx + Math.cos(a) * r;
      const y = cx + Math.sin(a) * r;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
  };
  const r = (color >> 16) & 255;
  const g = (color >> 8) & 255;
  const b = color & 255;
  const mix = (k: number, to: number) => `rgb(${Math.round(r + (to - r) * k)},${Math.round(g + (to - g) * k)},${Math.round(b + (to - b) * k)})`;
  shape(1);
  ctx.fillStyle = mix(0.35, 0);
  ctx.fill();
  ctx.lineWidth = Math.max(1, size * 0.018);
  ctx.strokeStyle = "rgba(40,20,10,0.8)";
  ctx.stroke();
  shape(0.72);
  ctx.fillStyle = mix(0, 0);
  ctx.fill();
  shape(0.42);
  ctx.fillStyle = mix(0.75, 255);
  ctx.fill();
  return c;
}

/** Lenha de fogueira vista de cima: toras em estrela, desenhadas por código. */
export function drawLogs(size: number, burnt = false) {
  const c = canvas(size, size);
  const ctx = c.getContext("2d")!;
  ctx.translate(size / 2, size / 2);
  // Apagada: cinza no meio e a lenha mais escura, queimada.
  if (burnt) {
    const ash = ctx.createRadialGradient(0, 0, 0, 0, 0, size * 0.22);
    ash.addColorStop(0, "rgba(120,116,110,0.95)");
    ash.addColorStop(0.7, "rgba(70,66,62,0.8)");
    ash.addColorStop(1, "rgba(40,36,32,0)");
    ctx.fillStyle = ash;
    ctx.beginPath();
    ctx.arc(0, 0, size * 0.22, 0, Math.PI * 2);
    ctx.fill();
  }
  const n = 6;
  for (let i = 0; i < n; i++) {
    ctx.save();
    ctx.rotate((i / n) * Math.PI * 2 + 0.3);
    ctx.fillStyle = burnt ? (i % 2 ? "#3c2a1e" : "#33241a") : i % 2 ? "#6b4a30" : "#5a3d27";
    ctx.strokeStyle = "rgba(30,18,10,0.9)";
    ctx.lineWidth = size * 0.015;
    ctx.beginPath();
    ctx.roundRect(size * 0.05, -size * 0.055, size * 0.42, size * 0.11, size * 0.05);
    ctx.fill();
    ctx.stroke();
    // A ponta queimada.
    ctx.fillStyle = "#2a1c14";
    ctx.fillRect(size * 0.05, -size * 0.045, burnt ? size * 0.16 : size * 0.08, size * 0.09);
    ctx.restore();
  }
  return c;
}

/**
 * Os desenhos feitos por código que o catálogo usa como imagem ("gerado:<nome>"), até a arte de verdade chegar.
 * Um mod pode registrar outros aqui.
 */
export const GENERATED: Record<string, () => HTMLCanvasElement> = {
  lenha: () => drawLogs(512),
  "lenha-apagada": () => drawLogs(512, true),
};

/** A imagem de uma peça: arquivo, ou desenho gerado. */
export async function loadPieceImage(url: string): Promise<Pixels> {
  if (url.startsWith("gerado:")) {
    const c = GENERATED[url.slice(7)]?.() ?? canvas(4, 4);
    const d = c.getContext("2d")!.getImageData(0, 0, c.width, c.height);
    return { width: c.width, height: c.height, data: d.data };
  }
  return loadPixels(url);
}

/** Um endereço que o <img> entende (o desenho gerado vira uma imagem embutida, feita uma vez). */
const thumbs = new Map<string, string>();
export function imageUrl(url: string) {
  if (!url.startsWith("gerado:")) return url;
  let t = thumbs.get(url);
  if (!t) {
    t = GENERATED[url.slice(7)]?.().toDataURL() ?? "";
    thumbs.set(url, t);
  }
  return t;
}
