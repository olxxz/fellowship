import { describe, expect, it } from "vitest";
import { cleanAlpha, levelHeight, makeTileable, neutralize, trimRows, scatterInCircle, seamScore, seeded, type Pixels } from "./pixels";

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

  it("não deixa costura no meio da textura (nem perto das bordas de cima e de baixo)", () => {
    // Ruído com manchas grandes, que não emenda em nenhum dos dois sentidos.
    const rand = seeded(11);
    // Blocos de 7 px: a coluna do meio (31/32) cai dentro de um bloco, então qualquer salto ali é costura.
    const base = Array.from({ length: 10 * 10 }, () => rand() * 200);
    const img = image(64, 64, (x, y) => {
      const v = base[Math.floor(y / 7) * 10 + Math.floor(x / 7)]! + rand() * 4;
      return [v, v, v, 255];
    });
    const out = makeTileable(img);
    const at = (x: number, y: number) => out.data[(y * 64 + x) * 4]!;
    // Salto entre as colunas 31 e 32 (o meio), nas linhas de cima: tem que ser parecido com o salto entre vizinhas comuns.
    let mid = 0;
    let usual = 0;
    for (let y = 0; y < 4; y++) {
      mid += Math.abs(at(32, y) - at(31, y));
      usual += Math.abs(at(20, y) - at(19, y)) + Math.abs(at(44, y) - at(43, y));
    }
    expect(mid).toBeLessThan(usual + 20);
    expect(seamScore(out)).toBeLessThan(2);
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

describe("neutralize", () => {
  it("vira cinza claro, mantendo o contraste e a transparência", () => {
    const img = image(2, 1, (x) => (x === 0 ? [120, 60, 30, 255] : [60, 30, 15, 128]));
    const out = neutralize(img);
    expect(out.data[0]).toBe(out.data[1]);
    expect(out.data[1]).toBe(out.data[2]);
    expect(out.data[0]!).toBeGreaterThan(out.data[4]!);
    expect(out.data[7]).toBe(128);
  });
});

describe("levelHeight e trimRows", () => {
  it("leva a média do mapa de altura ao alvo, mantendo a diferença entre os pontos", () => {
    const img = image(2, 1, (x) => (x === 0 ? [170, 170, 170, 255] : [190, 190, 190, 255]));
    const out = levelHeight(img, 100);
    expect([out.data[0], out.data[4]]).toEqual([90, 110]);
  });

  it("corta as margens transparentes de cima e de baixo de uma faixa", () => {
    const img = image(4, 6, (_, y) => [0, 0, 0, y >= 2 && y <= 3 ? 255 : 0]);
    const out = trimRows(img);
    expect(out.height).toBe(2);
    expect(out.data[3]).toBe(255);
  });
});
