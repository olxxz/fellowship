import { describe, expect, it } from "vitest";
import { HOUSE_DEFAULTS, wallChains, houseAt, houseDims, nearestWall, normalizeHouse, openingPlace, openingSpot, toggleOpening, wallRuns, wallsForMesa, type House } from "./houses";
import { ellipseShape, lShape, rectShape } from "./outline";

const casa = (over: Partial<House> = {}): House => ({ id: 1, outline: rectShape(2, 3, 6, 6), floor: "madeira", roof: "palha", openings: [], ...over });

describe("normalizeHouse", () => {
  it("converte a casa antiga (retângulo e aberturas por lado) para contorno e perímetro", () => {
    const h = normalizeHouse({
      id: 7,
      x: 2,
      y: 3,
      w: 4,
      h: 3,
      floor: "pedra",
      roof: "barro",
      openings: [
        { side: "n", at: 1, kind: "porta" },
        { side: "l", at: 0, kind: "janela" },
        { side: "s", at: 0, kind: "porta", aberta: true },
        { side: "o", at: 2, kind: "janela" },
      ],
      level: 1,
    })!;
    expect(h.outline).toEqual(rectShape(2, 3, 6, 6));
    // Norte: 1,5. Leste: 4 + 0,5. Sul, quadrado 0 (o da esquerda): 4 + 3 + 3,5. Oeste, quadrado 2 (o de baixo): 11 + 0,5.
    expect(h.openings.map((o) => o.at)).toEqual([1.5, 4.5, 10.5, 11.5]);
    expect(h.openings[2]!.aberta).toBe(true);
    expect(h.level).toBe(1);
    // O meio da porta do sul fica de fato no quadrado da esquerda.
    expect(openingPlace(h, h.openings[2]!).center).toEqual([2.5, 6]);
    expect(openingPlace(h, h.openings[3]!).center).toEqual([2, 5.5]);
  });

  it("aceita o formato novo e recusa lixo", () => {
    const h = casa({ outline: lShape(0, 0, 4, 4) });
    expect(normalizeHouse(JSON.parse(JSON.stringify(h)))!.outline).toEqual(h.outline);
    expect(normalizeHouse({ id: 1, outline: [[0, 0]] })).toBeNull();
    expect(normalizeHouse("casa")).toBeNull();
  });
});

describe("paredes e aberturas", () => {
  it("uma porta no meio do lado de baixo divide a parede", () => {
    const h = casa({ openings: [{ at: 4 + 3 + 1.5, kind: "porta" }] });
    const runs = wallRuns(h);
    expect(runs.map((r) => [r.from, r.to, r.opening?.kind ?? null])).toEqual([
      [0, 8, null],
      [8, 9, "porta"],
      [9, 14, null],
    ]);
    const mesa = wallsForMesa(h);
    expect(mesa.filter((w) => w.kind === "porta")).toEqual([{ kind: "porta", aberta: false, points: [[5, 6], [4, 6]] }]);
    // Uma parede por lado (os trechos que atravessam quinas são cortados nelas).
    expect(mesa.filter((w) => w.kind === "parede")).toHaveLength(5);
  });

  it("a porta que passa da volta do perímetro continua no começo", () => {
    const h = casa({ openings: [{ at: 0, kind: "porta", width: 2 }] });
    const runs = wallRuns(h);
    expect(runs[0]).toMatchObject({ from: 0, to: 1, opening: { kind: "porta" } });
    expect(runs[runs.length - 1]).toMatchObject({ from: 13, to: 14 });
    // Na Mesa, a porta é uma só.
    expect(wallsForMesa(h).filter((w) => w.kind === "porta")).toHaveLength(1);
  });

  it("encaixe: a porta cabe no lado e cai no meio de um quadrado", () => {
    const h = casa();
    expect(openingSpot(h, 1.3, 1, true)).toBe(1.5);
    // Não passa da ponta do lado.
    expect(openingSpot(h, 3.9, 1, true)).toBe(3.5);
    expect(openingSpot(h, 3.9, 2, false)).toBe(3);
    // Parede curva (lados curtos): fica onde clicou.
    const torre = casa({ outline: ellipseShape(0, 0, 4, 4) });
    expect(openingSpot(torre, 2.345, 1, true)).toBeCloseTo(2.345);
  });

  it("porta: põe fechada, abre, tira; com o outro tipo, troca", () => {
    let h = toggleOpening(casa(), 2.5, "porta");
    expect(h.openings).toEqual([{ at: 2.5, kind: "porta" }]);
    h = toggleOpening(h, 2.4, "porta");
    expect(h.openings).toEqual([{ at: 2.5, kind: "porta", aberta: true }]);
    h = toggleOpening(h, 2.5, "porta");
    expect(h.openings).toEqual([]);
    h = toggleOpening(toggleOpening(h, 2.5, "porta"), 2.5, "janela");
    expect(h.openings).toEqual([{ at: 2.5, kind: "janela" }]);
  });

  it("acha a construção e a parede (muralha: perto da linha)", () => {
    const h = casa();
    expect(houseAt([h], [3, 4])?.id).toBe(1);
    expect(houseAt([h], [9, 9])).toBeNull();
    expect(nearestWall(h, [3.5, 3.2])).toBeCloseTo(1.5);
    expect(nearestWall(h, [4, 4.5])).toBeNull();
    const muralha: House = { ...casa(), id: 2, open: true, outline: [[0, 0], [10, 0]] };
    expect(houseAt([muralha], [5, 0.2])?.id).toBe(2);
    expect(houseAt([muralha], [5, 1])).toBeNull();
  });
});

describe("houseDims", () => {
  it("sem medidas: as padrão; o telhado sobe até o meio do lado curto", () => {
    const d = houseDims(casa());
    expect(d.wallHeight).toBe(HOUSE_DEFAULTS.wallHeight);
    // Lado curto 3: profundidade 1,5 + beiral, a 35°.
    expect(d.rise).toBeCloseTo((1.5 + HOUSE_DEFAULTS.eave) * 1.5 * Math.tan((35 * Math.PI) / 180), 1);
  });

  it("ameias e sem telhado; muralha nunca tem telhado; duas águas fora do retângulo vira quatro", () => {
    expect(houseDims(casa({ roofShape: "ameias", wallHeight: 8 })).ridge).toBeCloseTo(9.1);
    expect(houseDims(casa({ roofShape: "nenhum" })).ridge).toBe(3);
    expect(houseDims({ ...casa(), open: true, roofShape: "quatro" }).roofShape).toBe("nenhum");
    expect(houseDims(casa({ outline: lShape(0, 0, 4, 4), roofShape: "duas" })).roofShape).toBe("quatro");
  });
});

describe("wallChains", () => {
  it("sem porta: a volta inteira; com porta: uma cadeia que passa pelas quinas (e pelo começo do contorno)", () => {
    expect(wallChains(casa())).toEqual([{ points: rectShape(2, 3, 6, 6), loop: true }]);
    // Porta no sul (perímetro 8 a 9): a parede vai de x=4 no sul, sobe pelo oeste, passa pelo norte e pelo leste e
    // volta até x=5 no sul. A janela não corta.
    const h = casa({ openings: [{ at: 8.5, kind: "porta" }, { at: 1.5, kind: "janela" }] });
    expect(wallChains(h)).toEqual([
      {
        points: [
          [4, 6],
          [2, 6],
          [2, 3],
          [6, 3],
          [6, 6],
          [5, 6],
        ],
        loop: false,
      },
    ]);
  });

  it("muralha: a linha, cortada no portão", () => {
    const m: House = { ...casa(), open: true, outline: [[0, 0], [10, 0], [10, 6]], openings: [{ at: 5, kind: "porta", width: 2 }] };
    expect(wallChains(m)).toEqual([
      { points: [[0, 0], [4, 0]], loop: false },
      { points: [[6, 0], [10, 0], [10, 6]], loop: false },
    ]);
  });
});
