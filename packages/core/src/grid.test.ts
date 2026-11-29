import { describe, expect, it } from "vitest";
import { detectGrid } from "./grid";

function gridImage(w: number, h: number, cell: number, ox: number, oy: number, noise = 0) {
  const g = new Float64Array(w * h);
  let seed = 7;
  const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const line = (x - ox) % cell === 0 || (y - oy) % cell === 0;
      g[y * w + x] = (line ? 40 : 220) + (rand() - 0.5) * noise;
    }
  return g;
}

describe("detectGrid", () => {
  it("acha o tamanho do quadrado e o deslocamento", () => {
    const r = detectGrid(gridImage(600, 400, 37, 10, 22, 60), 600, 400)!;
    expect(r.cell).toBeCloseTo(37, 0);
    expect(r.offsetX * r.cell).toBeCloseTo(10, -1);
    expect(r.offsetY * r.cell).toBeCloseTo(22, -1);
    expect(r.confidence).toBeGreaterThan(0.3);
  });

  it("imagem lisa não é grade", () => {
    expect(detectGrid(new Float64Array(200 * 200).fill(128), 200, 200)).toBeNull();
  });
});
