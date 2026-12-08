import { describe, expect, it } from "vitest";
import { coastDistance, distanceTo, field, generateWorld, noise2 } from "./worldgen";

describe("mapa-múndi", () => {
  it("ruído é o mesmo para a mesma semente e fica entre 0 e 1", () => {
    const a = noise2("x");
    const b = noise2("x");
    for (let i = 0; i < 50; i++) {
      const v = a(i * 0.37, i * 0.11);
      expect(v).toBe(b(i * 0.37, i * 0.11));
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(1);
    }
  });

  it("distância até a terra cresce para longe da ilha, com sinal (mar +, terra −)", () => {
    const f = field(21, 21);
    for (let y = 8; y <= 12; y++) for (let x = 8; x <= 12; x++) f.data[y * 21 + x] = 1;
    const d = distanceTo(f, (v) => v >= 0.5);
    expect(d[10 * 21 + 10]).toBe(0);
    expect(d[10 * 21 + 14]).toBeCloseTo(2, 5);
    expect(d[10 * 21 + 20]).toBeCloseTo(8, 5);
    const s = coastDistance(f);
    expect(s[10 * 21 + 14]!).toBeGreaterThan(0);
    expect(s[10 * 21 + 10]!).toBeLessThan(0);
  });

  it("gera um continente com terra, mar, biomas e rios que terminam no mar", () => {
    const w = 128;
    const h = 96;
    const g = generateWorld(w, h, "Edoran");
    const landShare = g.land.data.reduce((s, v) => s + v, 0) / (w * h);
    expect(landShare).toBeGreaterThan(0.1);
    expect(landShare).toBeLessThan(0.8);
    // Borda é mar.
    expect(g.land.data[0]).toBe(0);
    expect(g.land.data[w * h - 1]).toBe(0);
    for (const r of g.rivers) {
      const [x, y] = r[r.length - 1]!;
      const near = [-1, 0, 1].some((dx) => [-1, 0, 1].some((dy) => g.land.data[(Math.round(y * h) + dy) * w + Math.round(x * w) + dx] === 0));
      expect(near).toBe(true);
    }
    // Mesma semente, mesmo mundo.
    expect(generateWorld(w, h, "Edoran").land.data).toEqual(g.land.data);
  });
});
