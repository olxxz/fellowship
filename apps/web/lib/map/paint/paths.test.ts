import { describe, expect, it } from "vitest";
import { distanceToPath, pathLength, resample, ribbon, smooth, type Pt } from "./paths";

describe("caminhos", () => {
  it("resample tira os pontos colados e mantém as pontas", () => {
    const pts: Pt[] = Array.from({ length: 101 }, (_, i) => [i, 0]);
    const r = resample(pts, 10);
    expect(r[0]).toEqual([0, 0]);
    expect(r[r.length - 1]).toEqual([100, 0]);
    expect(r.length).toBe(11);
  });

  it("smooth mantém as pontas e arredonda o canto", () => {
    const s = smooth([
      [0, 0],
      [100, 0],
      [100, 100],
    ]);
    expect(s[0]).toEqual([0, 0]);
    expect(s[s.length - 1]).toEqual([100, 100]);
    // O canto (100, 0) não fica mais na linha: foi cortado.
    expect(s.some(([x, y]) => x === 100 && y === 0)).toBe(false);
    // Cortar o canto encurta a linha.
    expect(pathLength(s)).toBeLessThan(200);
  });

  it("ribbon: dois vértices por ponto, a meia largura de cada lado, e a textura repetindo pelo comprimento", () => {
    const { positions, uvs, indices } = ribbon(
      [
        [0, 0],
        [200, 0],
      ],
      10,
      100,
    );
    // Linha horizontal: os lados ficam 10 acima e 10 abaixo.
    expect(Array.from(positions)).toEqual([0, 10, 0, -10, 200, 10, 200, -10]);
    // 200 de comprimento com uma repetição a cada 100: u vai de 0 a 2 (a textura aparece duas vezes, sem esticar).
    expect(uvs[4]).toBe(2);
    expect(indices.length).toBe(6);
  });

  it("distância até a linha", () => {
    const line: Pt[] = [
      [0, 0],
      [100, 0],
    ];
    expect(distanceToPath(line, 50, 30)).toBeCloseTo(30);
    expect(distanceToPath(line, 130, 0)).toBeCloseTo(30);
  });
});
