import { describe, expect, it } from "vitest";
import { chamferedDie, DIE_SIDES, polyhedron, upFace, type Vec3 } from "./geometry";

const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const center = (pts: Vec3[]): Vec3 => [0, 1, 2].map((k) => pts.reduce((s, p) => s + p[k]!, 0) / pts.length) as Vec3;

describe("geometria dos dados", () => {
  it("cada dado tem o número certo de faces, e os números vão de 1 a N", () => {
    for (const sides of DIE_SIDES) {
      const die = chamferedDie(sides);
      expect(die.normals).toHaveLength(sides);
      expect([...die.values].sort((a, b) => a - b)).toEqual(Array.from({ length: sides }, (_, i) => i + 1));
    }
  });

  it("faces opostas somam N + 1 (menos no d4)", () => {
    for (const sides of DIE_SIDES.filter((s) => s !== 4)) {
      const die = chamferedDie(sides);
      die.normals.forEach((n, i) => {
        const opposite = die.normals.reduce((best, m, j) => (dot(n, m) < dot(n, die.normals[best]!) ? j : best), 0);
        expect(die.values[i]! + die.values[opposite]!).toBe(sides + 1);
      });
    }
  });

  it("chanfro: faces + uma tira por aresta + um canto por vértice, todos virados para fora", () => {
    const expected: Record<number, number> = { 4: 4 + 6 + 4, 6: 6 + 12 + 8, 8: 8 + 12 + 6, 10: 10 + 20 + 12, 12: 12 + 30 + 20, 20: 20 + 30 + 12 };
    for (const sides of DIE_SIDES) {
      const die = chamferedDie(sides);
      expect(die.polygons).toHaveLength(expected[sides]!);
      for (const poly of die.polygons) {
        const c = center(poly.points);
        const [a, b, d] = poly.points as [Vec3, Vec3, Vec3];
        const u: Vec3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
        const v: Vec3 = [d[0] - a[0], d[1] - a[1], d[2] - a[2]];
        const n: Vec3 = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
        expect(dot(n, c)).toBeGreaterThan(0);
      }
      expect(die.textScale).toBeGreaterThan(0.3);
      expect(die.textScale).toBeLessThanOrEqual(1);
    }
  });

  it("as faces do poliedro ficam em volta da normal de fora (a física precisa)", () => {
    for (const sides of DIE_SIDES) {
      const p = polyhedron(sides);
      for (const f of p.faces) {
        const pts = f.map((i) => p.vertices[i]!);
        const [a, b, d] = pts as [Vec3, Vec3, Vec3];
        const n: Vec3 = [(b[1] - a[1]) * (d[2] - a[2]) - (b[2] - a[2]) * (d[1] - a[1]), (b[2] - a[2]) * (d[0] - a[0]) - (b[0] - a[0]) * (d[2] - a[2]), (b[0] - a[0]) * (d[1] - a[1]) - (b[1] - a[1]) * (d[0] - a[0])];
        expect(dot(n, center(pts))).toBeGreaterThan(0);
      }
    }
  });

  it("acha a face de cima pela rotação", () => {
    const die = chamferedDie(6);
    const top = upFace(die.normals, [0, 0, 0, 1]);
    expect(die.normals[top]![1]).toBeCloseTo(1);
    // Meia volta em X: a de cima vira a de baixo.
    const flipped = upFace(die.normals, [1, 0, 0, 0]);
    expect(die.normals[flipped]![1]).toBeCloseTo(-1);
  });
});
