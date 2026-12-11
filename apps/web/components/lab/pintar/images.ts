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
export function drawLogs(size: number) {
  const c = canvas(size, size);
  const ctx = c.getContext("2d")!;
  ctx.translate(size / 2, size / 2);
  const n = 6;
  for (let i = 0; i < n; i++) {
    ctx.save();
    ctx.rotate((i / n) * Math.PI * 2 + 0.3);
    ctx.fillStyle = i % 2 ? "#6b4a30" : "#5a3d27";
    ctx.strokeStyle = "rgba(30,18,10,0.9)";
    ctx.lineWidth = size * 0.015;
    ctx.beginPath();
    ctx.roundRect(size * 0.05, -size * 0.055, size * 0.42, size * 0.11, size * 0.05);
    ctx.fill();
    ctx.stroke();
    // A ponta queimada.
    ctx.fillStyle = "#2a1c14";
    ctx.fillRect(size * 0.05, -size * 0.045, size * 0.08, size * 0.09);
    ctx.restore();
  }
  return c;
}
