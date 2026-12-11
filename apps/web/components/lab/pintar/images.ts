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
 * Os desenhos feitos por código que o catálogo usa como imagem ("gerado:<nome>"), até a arte de verdade chegar.
 * Um mod pode registrar outros aqui.
 */
export const GENERATED: Record<string, () => HTMLCanvasElement> = {};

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
