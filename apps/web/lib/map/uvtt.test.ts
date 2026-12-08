import { describe, expect, it } from "vitest";
import { isUvttName, parseUvtt, sceneNameFromFile, UvttError } from "./uvtt";

// PNG de 1×1 em base64.
const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

const sample = (extra: Record<string, unknown> = {}) =>
  JSON.stringify({
    format: 0.3,
    resolution: { map_origin: { x: 0, y: 0 }, map_size: { x: 10, y: 6 }, pixels_per_grid: 128 },
    line_of_sight: [
      [
        { x: 0, y: 0 },
        { x: 10, y: 0 },
        { x: 10, y: 0 },
        { x: 10, y: 6 },
      ],
      [{ x: 3, y: 3 }],
    ],
    objects_line_of_sight: [
      [
        { x: 4, y: 4 },
        { x: 5.12345, y: 4 },
      ],
    ],
    portals: [
      { position: { x: 5, y: 0 }, bounds: [{ x: 4.5, y: 0 }, { x: 5.5, y: 0 }], rotation: 0, closed: true, freestanding: false },
      { position: { x: 2, y: 6 }, bounds: [{ x: 1.5, y: 6 }, { x: 2.5, y: 6 }], closed: false },
    ],
    lights: [{ position: { x: 2, y: 2 }, range: 4, intensity: 0.8, color: "ffeccd8b", shadows: true }],
    image: PNG,
    ...extra,
  });

describe("Universal VTT", () => {
  it("lê tamanho, paredes, portas, luzes e a imagem", () => {
    const m = parseUvtt(sample());
    expect(m.cols).toBe(10);
    expect(m.rows).toBe(6);
    expect(m.pixelsPerGrid).toBe(128);
    // O ponto repetido some; a linha de um ponto só é pulada.
    expect(m.walls).toEqual([
      {
        kind: "parede",
        points: [
          [0, 0],
          [10, 0],
          [10, 6],
        ],
      },
      {
        kind: "objeto",
        points: [
          [4, 4],
          [5.123, 4],
        ],
      },
    ]);
    expect(m.doors).toEqual([
      {
        points: [
          [4.5, 0],
          [5.5, 0],
        ],
        closed: true,
      },
      {
        points: [
          [1.5, 6],
          [2.5, 6],
        ],
        closed: false,
      },
    ]);
    expect(m.lights).toEqual([{ x: 2, y: 2, range: 4, color: "#eccd8b", intensity: 0.8 }]);
    expect(m.image?.type).toBe("image/png");
    expect(m.image?.bytes.length).toBeGreaterThan(20);
  });

  it("desloca tudo pela origem do mapa (o canto da imagem vira 0,0)", () => {
    const m = parseUvtt(sample({ resolution: { map_origin: { x: -2, y: 1 }, map_size: { x: 10, y: 6 }, pixels_per_grid: 100 } }));
    expect(m.walls[0]!.points[0]).toEqual([2, -1]);
    expect(m.lights[0]).toMatchObject({ x: 4, y: 1 });
  });

  it("corta linhas compridas demais em pedaços que se emendam", () => {
    const long = Array.from({ length: 4500 }, (_, i) => ({ x: i * 0.1, y: 0 }));
    const m = parseUvtt(sample({ line_of_sight: [long], objects_line_of_sight: [] }));
    expect(m.walls.map((w) => w.points.length)).toEqual([2000, 2000, 502]);
    expect(m.walls[1]!.points[0]).toEqual(m.walls[0]!.points[1999]);
  });

  it("recusa o que não é mapa, tamanho absurdo e imagem que não é imagem", () => {
    expect(() => parseUvtt("não é json")).toThrow(UvttError);
    expect(() => parseUvtt(JSON.stringify({ format: 0.3 }))).toThrow(/tamanho do mapa/);
    expect(() => parseUvtt(sample({ resolution: { map_size: { x: 5000, y: 2 } } }))).toThrow(/fora do que a Mesa aceita/);
    expect(() => parseUvtt(sample({ image: btoa("não é imagem") }))).toThrow(/não é PNG/);
  });

  it("aceita imagem com prefixo data: e arquivo sem imagem", () => {
    expect(parseUvtt(sample({ image: `data:image/png;base64,${PNG}` })).image?.type).toBe("image/png");
    expect(parseUvtt(sample({ image: undefined })).image).toBeNull();
  });

  it("nomes de arquivo e de cena", () => {
    expect(isUvttName("Taverna.DD2VTT")).toBe(true);
    expect(isUvttName("mapa.png")).toBe(false);
    expect(sceneNameFromFile("taverna-do_grifo.dd2vtt")).toBe("Taverna do grifo");
    expect(sceneNameFromFile(".dd2vtt")).toBe("Mapa importado");
  });
});
