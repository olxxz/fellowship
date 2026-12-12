import { describe, expect, it } from "vitest";
import { GRID_DEFAULT, gridLines, normalizeGrid, shiftGrid, snapPoint } from "./grid";

describe("grade", () => {
  it("quadrada: uma linha por quadrado, mais as bordas", () => {
    const lines = gridLines(GRID_DEFAULT, 4, 3);
    expect(lines).toHaveLength(5 + 4);
    // Grade de 3 m: uma linha a cada dois quadrados.
    expect(gridLines({ ...GRID_DEFAULT, size: 3 }, 4, 4)).toHaveLength(3 + 3);
  });

  it("hexágonos: todos os lados do mesmo tamanho e sem linha repetida", () => {
    for (const kind of ["hexPonta", "hexLado"] as const) {
      const lines = gridLines({ ...GRID_DEFAULT, kind }, 6, 6);
      const side = 1 / Math.sqrt(3);
      for (const [a, b] of lines) expect(Math.hypot(b[0] - a[0], b[1] - a[1])).toBeCloseTo(side);
      const key = ([a, b]: [number[], number[]]) => [a, b].map((p) => p.map((v) => v.toFixed(3)).join(",")).sort().join("|");
      expect(new Set(lines.map(key)).size).toBe(lines.length);
    }
  });

  it("encaixe na grade, no meio passo e livre", () => {
    expect(snapPoint(GRID_DEFAULT, [1.4, 2.6], "grade")).toEqual([1, 3]);
    expect(snapPoint(GRID_DEFAULT, [1.4, 2.6], "meia")).toEqual([1.5, 2.5]);
    expect(snapPoint(GRID_DEFAULT, [1.4, 2.6], "livre")).toEqual([1.4, 2.6]);
    // Grade de 3 m começando no quadrado 1.
    expect(snapPoint({ ...GRID_DEFAULT, size: 3, ox: 1, oy: 1 }, [3.8, 0.2], "grade")).toEqual([3, 1]);
  });

  it("a origem anda com o mapa e os valores guardados são corrigidos", () => {
    expect(shiftGrid({ ...GRID_DEFAULT, size: 4.5 }, 4, 0).ox).toBeCloseTo(1);
    expect(normalizeGrid({ kind: "triangulo", size: 99, ox: 5 })).toEqual({ kind: "quadrada", size: 15, ox: 5, oy: 0 });
    expect(normalizeGrid(null)).toEqual(GRID_DEFAULT);
  });
});
