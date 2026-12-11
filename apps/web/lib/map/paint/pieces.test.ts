import { describe, expect, it } from "vitest";
import { insidePolygon, visibilityPolygon } from "./lighting";
import { blocks, convexHull, outlineFromAlpha, resolveState, scaleVolumes, stateList, volumeSegments, type PieceBase, type Volume } from "./pieces";

const rodas: Volume = { shape: { type: "rect", x: 0, y: 0, w: 0.1, h: 0.2 }, bottom: 0, top: 0.9, label: "rodas" };
const cacamba: Volume = { shape: { type: "rect", x: 0, y: 0, w: 0.5, h: 0.6 }, bottom: 0.6, top: 1.2, label: "caçamba" };

describe("estados", () => {
  const fogueira: PieceBase = {
    url: "/lenha.webp",
    label: "Fogueira",
    volumes: [rodas],
    light: { kind: "fogueira" },
    states: [
      { id: "acesa", label: "Acesa" },
      { id: "apagada", label: "Apagada", light: null },
      { id: "magica", label: "Fogo mágico", light: { kind: "magica" }, url: "/lenha-azul.webp" },
    ],
  };

  it("lista os estados; sem estados, um só (o padrão)", () => {
    expect(stateList(fogueira).map((s) => s.id)).toEqual(["acesa", "apagada", "magica"]);
    expect(stateList({ url: "/x.webp", label: "Pedra" })).toEqual([{ id: "padrao", label: "Pedra" }]);
  });

  it("o estado herda da peça o que não muda e troca o resto", () => {
    expect(resolveState(fogueira, "acesa").light?.kind).toBe("fogueira");
    expect(resolveState(fogueira, "apagada").light).toBeNull();
    const m = resolveState(fogueira, "magica");
    expect(m.light?.kind).toBe("magica");
    expect(m.url).toBe("/lenha-azul.webp");
    expect(m.volumes).toEqual([rodas]);
  });

  it("estado que não existe vira o primeiro; a altura sai do volume mais alto", () => {
    expect(resolveState(fogueira, "sumiu").id).toBe("acesa");
    expect(resolveState({ url: "/c.webp", label: "Carroça", volumes: [rodas, cacamba] }).height).toBe(1.2);
  });
});

describe("volumes e luz", () => {
  it("bloqueia só a luz que está entre o baixo e o cima", () => {
    expect(blocks(rodas, 0.3)).toBe(true);
    expect(blocks(cacamba, 0.3)).toBe(false); // passa por baixo da caçamba
    expect(blocks(cacamba, 1.2)).toBe(false); // no topo, passa
    expect(blocks(cacamba, 2)).toBe(false); // acima, passa
  });

  it("os segmentos acompanham o giro e o tamanho do objeto", () => {
    const v: Volume = { shape: { type: "rect", x: 0.25, y: 0, w: 0.1, h: 0.1 }, bottom: 0, top: 1 };
    // Imagem de 200×100 em (1000, 1000), girada 90°: o retângulo que estava à direita (x +50) vai para baixo (y +50).
    const segs = volumeSegments(v, { x: 1000, y: 1000, rot: Math.PI / 2, w: 200, h: 100 });
    const xs = segs.flatMap((s) => [s[0], s[2]]);
    const ys = segs.flatMap((s) => [s[1], s[3]]);
    expect((Math.min(...xs) + Math.max(...xs)) / 2).toBeCloseTo(1000);
    expect((Math.min(...ys) + Math.max(...ys)) / 2).toBeCloseTo(1050);
  });

  it("um volume entre a luz e o ponto faz sombra; acima da luz, não importa a forma", () => {
    const segs = volumeSegments({ shape: { type: "circle", x: 0, y: 0, r: 0.1 }, bottom: 0, top: 2 }, { x: 100, y: 0, rot: 0, w: 100, h: 100 });
    const poly = visibilityPolygon(0, 0, 300, segs);
    expect(insidePolygon(200, 0, poly)).toBe(false);
    expect(insidePolygon(0, 150, poly)).toBe(true);
  });

  it("mudar a altura do objeto escala baixo e cima", () => {
    expect(scaleVolumes([cacamba], 2)[0]).toMatchObject({ bottom: 1.2, top: 2.4 });
  });
});

describe("contorno automático", () => {
  it("fecho convexo de um quadrado com um ponto no meio", () => {
    const h = convexHull([
      [0, 0],
      [10, 0],
      [10, 10],
      [0, 10],
      [5, 5],
    ]);
    expect(h).toHaveLength(4);
  });

  it("acha o retângulo visível da imagem, em frações", () => {
    // 100×100, só o miolo de 20 a 80 visível (alfa no 4º canal).
    const w = 100;
    const data = new Uint8Array(w * w * 4);
    for (let y = 20; y < 80; y++) for (let x = 20; x < 80; x++) data[(y * w + x) * 4 + 3] = 255;
    const pts = outlineFromAlpha(data, w, w);
    const xs = pts.filter((_, i) => i % 2 === 0);
    const ys = pts.filter((_, i) => i % 2 === 1);
    expect(Math.min(...xs)).toBeCloseTo(-0.3, 1);
    expect(Math.max(...xs)).toBeCloseTo(0.3, 1);
    expect(Math.min(...ys)).toBeCloseTo(-0.3, 1);
    expect(Math.max(...ys)).toBeCloseTo(0.3, 1);
    expect(pts.length / 2).toBeLessThanOrEqual(12);
  });
});
