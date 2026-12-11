import { describe, expect, it } from "vitest";
import { boxSegments, circleSegments, falloff, insidePolygon, visibilityPolygon, type Segment } from "./lighting";

describe("visibilityPolygon", () => {
  it("sem nada em volta: a luz chega até a caixa do alcance", () => {
    const poly = visibilityPolygon(0, 0, 10, []);
    expect(insidePolygon(9, 9, poly)).toBe(true);
    expect(insidePolygon(-9, 5, poly)).toBe(true);
  });

  it("uma parede faz sombra atrás dela, não na frente", () => {
    const wall: Segment = [5, -3, 5, 3];
    const poly = visibilityPolygon(0, 0, 10, [wall]);
    expect(insidePolygon(4, 0, poly)).toBe(true);
    expect(insidePolygon(7, 0, poly)).toBe(false);
    expect(insidePolygon(7, 6, poly)).toBe(true);
  });

  it("uma casa fechada: a luz de dentro não sai; com um vão (janela) sai por ele", () => {
    const closed = boxSegments(0, 0, 4, 4, 0);
    const inside = visibilityPolygon(0, 0, 12, closed);
    expect(insidePolygon(2, 2, inside)).toBe(true);
    expect(insidePolygon(8, 0, inside)).toBe(false);
    // Parede da direita com um vão de y=-1 a y=1.
    const withWindow: Segment[] = [...closed.filter((s) => !(s[0] === 4 && s[2] === 4)), [4, -4, 4, -1], [4, 1, 4, 4]];
    const out = visibilityPolygon(0, 0, 12, withWindow);
    expect(insidePolygon(8, 0, out)).toBe(true);
    expect(insidePolygon(8, 5, out)).toBe(false);
  });

  it("um tronco faz uma sombra estreita", () => {
    const poly = visibilityPolygon(0, 0, 10, circleSegments(4, 0, 0.5));
    expect(insidePolygon(7, 0, poly)).toBe(false);
    expect(insidePolygon(7, 2, poly)).toBe(true);
  });
});

describe("falloff", () => {
  it("cheia no centro, nada no alcance", () => {
    expect(falloff(0, 5)).toBe(1);
    expect(falloff(5, 5)).toBe(0);
    expect(falloff(2.5, 5)).toBeCloseTo(0.25);
  });
  it("uma parede comprida não deixa dente escuro perto da borda do alcance", () => {
    // Parede horizontal bem mais larga que o alcance, 50 acima da luz.
    const poly = visibilityPolygon(0, 0, 100, [[-500, -50, 500, -50]]);
    // Rente à parede, perto da borda da caixa: iluminado (a parte da luz que passa do círculo some pelo degradê).
    expect(insidePolygon(-90, -45, poly)).toBe(true);
    expect(insidePolygon(90, -45, poly)).toBe(true);
    // Atrás da parede, não.
    expect(insidePolygon(-10, -60, poly)).toBe(false);
  });
});
