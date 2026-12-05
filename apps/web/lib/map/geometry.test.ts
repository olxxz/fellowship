import { describe, expect, it } from "vitest";
import { areaLabel, conePolygon, distance, drawingHit, fogCovers, formatDistance, pathDistance, pointInPolygon, simplify, snap, squareRect, type Pt } from "./geometry";

describe("régua", () => {
  it("diagonais pela regra da cena", () => {
    expect(distance([0, 0], [3, 4], "igual")).toBe(4);
    expect(distance([0, 0], [3, 4], "alternada")).toBe(5);
    expect(distance([0, 0], [3, 4], "real")).toBe(5);
    expect(distance([0, 0], [4, 4], "alternada")).toBe(6);
  });

  it("caminho com paradas: na alternada a contagem das diagonais continua", () => {
    const path: Pt[] = [[0, 0], [1, 1], [2, 2], [3, 3]];
    expect(pathDistance(path, "alternada")).toBe(4); // 1 + 2 + 1
    expect(pathDistance(path, "igual")).toBe(3);
  });

  it("texto em quadrados e na unidade da cena", () => {
    expect(formatDistance(6, 1.5, "m")).toBe("6 quadrados · 9 m");
    expect(formatDistance(1, 5, "ft")).toBe("1 quadrado · 5 ft");
    expect(formatDistance(Math.hypot(3, 4) + 0.04, 1.5, "m")).toBe("5 quadrados · 7,5 m");
  });

  it("encaixe em meio quadrado", () => {
    expect(snap([1.3, 2.74])).toEqual([1.5, 2.5]);
  });
});

describe("áreas", () => {
  it("cone: largura na ponta igual ao comprimento", () => {
    const poly = conePolygon([0, 0], [6, 0], 2);
    const first = poly[1]!;
    const last = poly[poly.length - 1]!;
    expect(Math.hypot(first[0] - last[0], first[1] - last[1])).toBeCloseTo(6 * (2 * Math.sin(Math.atan(0.5))), 6);
    expect(pointInPolygon([3, 0], poly)).toBe(true);
    expect(pointInPolygon([3, 2], poly)).toBe(false);
  });

  it("quadrado: lado é o maior deslocamento, para qualquer lado", () => {
    expect(squareRect([2, 2], [0, 1])).toEqual([[2, 2], [0, 2], [0, 0], [2, 0]]);
  });

  it("nomes com a medida", () => {
    expect(areaLabel("circulo", [0, 0], [3, 0], 1.5, "m")).toBe("raio 4,5 m");
    expect(areaLabel("quadrado", [0, 0], [2, 1], 5, "ft")).toBe("lado 10 ft");
    expect(areaLabel("traco", [0, 0], [2, 1], 5, "ft")).toBe("");
  });
});

describe("borracha", () => {
  const base = { width: 0.1, points: [] as Array<[number, number]> };
  it("traço: pega perto da linha", () => {
    const d = { ...base, kind: "traco" as const, points: [[0, 0], [10, 0]] as Array<[number, number]> };
    expect(drawingHit(d, [5, 0.2], 0.2)).toBe(true);
    expect(drawingHit(d, [5, 1], 0.2)).toBe(false);
  });
  it("áreas: por dentro ou pela borda", () => {
    const c = { ...base, kind: "circulo" as const, points: [[0, 0], [2, 0]] as Array<[number, number]> };
    expect(drawingHit(c, [1, 1], 0.1)).toBe(true);
    expect(drawingHit(c, [3, 0], 0.5)).toBe(false);
    const sq = { ...base, kind: "quadrado" as const, points: [[0, 0], [2, 2]] as Array<[number, number]> };
    expect(drawingHit(sq, [1, 1], 0.1)).toBe(true);
    expect(drawingHit(sq, [2.3, 1], 0.4)).toBe(true);
    expect(drawingHit(sq, [3, 1], 0.4)).toBe(false);
  });
});

describe("simplificar traço", () => {
  it("tira os pontos quase em linha e guarda as curvas", () => {
    const pts: Pt[] = Array.from({ length: 50 }, (_, i) => [i / 10, i < 25 ? 0.001 * (i % 2) : (i - 25) / 10]);
    const out = simplify(pts, 0.01);
    expect(out.length).toBeLessThan(6);
    expect(out[0]).toEqual(pts[0]);
    expect(out[out.length - 1]).toEqual(pts[49]);
  });
});

describe("névoa", () => {
  it("começa coberta; vale a última pincelada que passou pelo ponto", () => {
    expect(fogCovers([], [0, 0])).toBe(true);
    const ops = [
      { mode: "revelar" as const, shape: "retangulo" as const, points: [[0, 0], [10, 10]] as Array<[number, number]>, radius: 0 },
      { mode: "esconder" as const, shape: "pincel" as const, points: [[5, 5], [6, 5]] as Array<[number, number]>, radius: 1 },
    ];
    expect(fogCovers(ops, [1, 1])).toBe(false);
    expect(fogCovers(ops, [5.5, 5.5])).toBe(true);
    expect(fogCovers(ops, [20, 20])).toBe(true);
    expect(fogCovers([...ops, { mode: "revelar" as const, shape: "tudo" as const, points: [], radius: 0 }], [5.5, 5.5])).toBe(false);
  });
});
