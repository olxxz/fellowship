import { describe, expect, it } from "vitest";
import { cleanOutline, contains, ellipseShape, lShape, maxRoofDepth, octagonShape, offsetOutline, overlaps, perimeter, pointAt, project, rectShape, rectangleEnds, roofDepth, roofEdges, rotate, signedArea, type Pt } from "./outline";

describe("contorno", () => {
  it("cleanOutline põe no sentido horário e tira pontos no meio de uma reta", () => {
    const anti: Pt[] = [
      [0, 0],
      [0, 2],
      [1, 2],
      [2, 2],
      [2, 0],
    ];
    const c = cleanOutline(anti, true);
    expect(signedArea(c)).toBeGreaterThan(0);
    expect(c).toHaveLength(4);
  });

  it("perímetro, ponto numa posição e projeção", () => {
    const r = rectShape(0, 0, 4, 2);
    expect(perimeter(r, true)).toBe(12);
    expect(pointAt(r, true, 5).p).toEqual([4, 1]);
    // Dá a volta.
    expect(pointAt(r, true, 13).p).toEqual([1, 0]);
    const p = project(r, true, [2, 2.4]);
    expect(p.s).toBeCloseTo(4 + 2 + 2);
    expect(p.dist).toBeCloseTo(0.4);
  });

  it("dentro e sobreposição (encostar não conta)", () => {
    const a = rectShape(0, 0, 4, 4);
    expect(contains(a, [1, 1])).toBe(true);
    expect(contains(lShape(0, 0, 4, 4, 1), [3, 1])).toBe(false);
    expect(overlaps(a, rectShape(4, 0, 6, 4))).toBe(false);
    expect(overlaps(a, rectShape(3, 1, 6, 2))).toBe(true);
    // Um dentro do outro.
    expect(overlaps(a, rectShape(1, 1, 2, 2))).toBe(true);
    // Em cruz (nenhum canto dentro do outro).
    expect(overlaps(rectShape(0, 1, 6, 2), rectShape(2, -1, 3, 5))).toBe(true);
  });

  it("offset para fora mantém cada lado à distância certa", () => {
    const o = offsetOutline(rectShape(0, 0, 4, 2), 0.5);
    expect(o).toEqual([
      [-0.5, -0.5],
      [4.5, -0.5],
      [4.5, 2.5],
      [-0.5, 2.5],
    ]);
  });

  it("formatos prontos saem horários e do tamanho da caixa", () => {
    for (const s of [lShape(0, 0, 6, 4), ellipseShape(0, 0, 6, 4), octagonShape(0, 0, 4, 4)]) expect(signedArea(s)).toBeGreaterThan(0);
    const e = ellipseShape(0, 0, 4, 4);
    expect(e.length % 4).toBe(0);
    expect(Math.max(...e.map((p) => p[0]))).toBeCloseTo(4);
    // Girar 90° em volta do centro troca largura por altura.
    const r = rotate(rectShape(0, 0, 4, 2), Math.PI / 2, [2, 1]);
    expect(Math.max(...r.map((p) => p[1])) - Math.min(...r.map((p) => p[1]))).toBeCloseTo(4);
  });
});

describe("telhado", () => {
  it("retângulo: quatro águas, a cumeeira no meio do lado curto", () => {
    const r = rectShape(0, 0, 6, 4);
    const edges = roofEdges(r);
    expect(roofDepth(edges, [3, 2]).depth).toBeCloseTo(2);
    expect(roofDepth(edges, [3, 1]).edge).toBe(0);
    // Na ponta: é a água do lado curto.
    expect(roofDepth(edges, [0.5, 2]).edge).toBe(3);
    expect(maxRoofDepth(r)).toBeCloseTo(2, 1);
  });

  it("duas águas: os lados curtos viram empena e a água vai até a ponta", () => {
    const r = rectShape(0, 0, 6, 4);
    const ends = rectangleEnds(r)!;
    expect(ends).toEqual([1, 3]);
    const edges = roofEdges(r, new Set(ends));
    // Perto da ponta, quem manda é o lado comprido (a empena não tem água).
    expect(roofDepth(edges, [0.2, 1]).edge).toBe(0);
    expect(roofDepth(edges, [0.2, 1]).depth).toBeCloseTo(1);
  });

  it("L: no braço é o lado mais perto, e a quina de dentro vira rincão (sem buraco)", () => {
    const l = lShape(0, 0, 3, 3, 1);
    const edges = roofEdges(l);
    // Meio do braço de baixo: cumeeira a 0,5.
    expect(roofDepth(edges, [2.5, 2.5]).depth).toBeCloseTo(0.5);
    // Perto da quina de dentro (1, 2), do lado do braço de pé: a parede x=1 manda.
    const q = roofDepth(edges, [0.7, 1.8]);
    expect(q.depth).toBeCloseTo(0.3);
    // Nenhum ponto de dentro fica sem dono.
    for (let x = 0.05; x < 3; x += 0.1) for (let y = 0.05; y < 3; y += 0.1) if (contains(l, [x, y])) expect(roofDepth(edges, [x, y]).edge).toBeGreaterThanOrEqual(0);
    expect(maxRoofDepth(l)).toBeCloseTo(0.5, 1);
  });

  it("redonda: um cone (a profundidade é a distância até a borda)", () => {
    const c = ellipseShape(0, 0, 6, 6);
    const edges = roofEdges(c);
    expect(roofDepth(edges, [3, 3]).depth).toBeCloseTo(3, 1);
    expect(roofDepth(edges, [3, 1]).depth).toBeCloseTo(1, 1);
  });
});
