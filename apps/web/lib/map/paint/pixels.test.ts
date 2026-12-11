import { describe, expect, it } from "vitest";
import { cleanAlpha, makeTileable, scatterInCircle, seamScore, seeded, type Pixels } from "./pixels";

const image = (w: number, h: number, f: (x: number, y: number) => [number, number, number, number]): Pixels => {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) data.set(f(x, y), (y * w + x) * 4);
  return { width: w, height: h, data };
};

describe("makeTileable", () => {
  it("some com a costura de uma textura que não emenda", () => {
    // Um degradê da esquerda para a direita: repetido, a borda pula do claro para o escuro.
    const rand = seeded(7);
    const img = image(64, 64, (x, y) => {
      const v = x * 3 + y + rand() * 6;
      return [v, v, v, 255];
    });
    expect(seamScore(img)).toBeGreaterThan(10);
    expect(seamScore(makeTileable(img))).toBeLessThan(2);
  });

  it("não mexe no meio da imagem", () => {
    const img = image(32, 32, (x, y) => [x * 8, y * 8, 0, 255]);
    const out = makeTileable(img);
    const i = (16 * 32 + 16) * 4;
    expect(Array.from(out.data.slice(i, i + 4))).toEqual(Array.from(img.data.slice(i, i + 4)));
  });
});

describe("cleanAlpha", () => {
  it("tira os pontinhos soltos e mantém o objeto", () => {
    // Um quadrado 10×10 no meio e dois pontos soltos.
    const img = image(20, 20, (x, y) => [0, 0, 0, (x >= 5 && x < 15 && y >= 5 && y < 15) || (x === 1 && y === 1) || (x === 18 && y === 2) ? 255 : 0]);
    const out = cleanAlpha(img, 5);
    const a = (x: number, y: number) => out.data[(y * 20 + x) * 4 + 3];
    expect(a(1, 1)).toBe(0);
    expect(a(18, 2)).toBe(0);
    expect(a(10, 10)).toBe(255);
    expect(a(5, 5)).toBe(255);
  });
});

describe("scatterInCircle", () => {
  it("espalha dentro do círculo, sem amontoar e sem encostar nos que já existem", () => {
    const existing = [{ x: 0, y: 0 }];
    const pts = scatterInCircle({ x: 0, y: 0, r: 100, gap: 20, max: 30, existing, rand: seeded(3) });
    expect(pts.length).toBeGreaterThan(5);
    for (const p of pts) {
      expect(Math.hypot(p.x, p.y)).toBeLessThanOrEqual(100);
      expect(Math.hypot(p.x, p.y)).toBeGreaterThanOrEqual(20);
      for (const q of pts) if (q !== p) expect(Math.hypot(p.x - q.x, p.y - q.y)).toBeGreaterThanOrEqual(20);
    }
  });

  it("a mesma semente dá os mesmos pontos", () => {
    const a = scatterInCircle({ x: 0, y: 0, r: 50, gap: 10, max: 8, existing: [], rand: seeded(9) });
    const b = scatterInCircle({ x: 0, y: 0, r: 50, gap: 10, max: 8, existing: [], rand: seeded(9) });
    expect(a).toEqual(b);
  });
});
