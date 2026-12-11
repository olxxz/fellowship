import { describe, expect, it } from "vitest";
import { gableRoof, HOUSE_DEFAULTS, houseDims, hipRoof, roofPlanes, houseAt, nearestWallCell, toggleOpening, wallPieces, wallsForMesa, type House } from "./houses";

const casa = (over: Partial<House> = {}): House => ({ id: 1, x: 2, y: 3, w: 4, h: 3, floor: "madeira", roof: "palha", openings: [], ...over });

describe("wallPieces", () => {
  it("sem aberturas: um trecho por lado", () => {
    const p = wallPieces(casa());
    expect(p).toHaveLength(4);
    expect(p.find((x) => x.side === "n")).toEqual({ side: "n", from: 0, to: 4 });
    expect(p.find((x) => x.side === "l")).toEqual({ side: "l", from: 0, to: 3 });
  });

  it("uma porta no meio do lado de baixo divide a parede em três pedaços", () => {
    const p = wallPieces(casa({ openings: [{ side: "s", at: 1, kind: "porta" }] })).filter((x) => x.side === "s");
    expect(p.map((x) => [x.from, x.to, x.opening?.kind ?? null])).toEqual([
      [0, 1, null],
      [1, 2, "porta"],
      [2, 4, null],
    ]);
  });
});

describe("hipRoof", () => {
  it("retângulo deitado: dois trapézios e dois triângulos, a cumeeira no meio", () => {
    const r = hipRoof(0, 0, 6, 4);
    expect(r.map((p) => p.points.length / 2)).toEqual([4, 4, 3, 3]);
    // A cumeeira vai de x=2 a x=4 na altura do meio.
    expect(r[0]!.points.slice(4)).toEqual([4, 2, 2, 2]);
    expect(r.map((p) => p.facing)).toEqual([
      [0, -1],
      [0, 1],
      [-1, 0],
      [1, 0],
    ]);
  });

  it("em pé: os trapézios ficam nas laterais", () => {
    const r = hipRoof(0, 0, 4, 6);
    expect(r[0]!.facing).toEqual([-1, 0]);
    expect(r[0]!.points.length / 2).toBe(4);
  });
});

describe("cliques", () => {
  it("acha a casa e a parede mais perto (por dentro ou por fora)", () => {
    const h = casa();
    expect(houseAt([h], 3, 4)?.id).toBe(1);
    expect(houseAt([h], 9, 9)).toBeNull();
    expect(nearestWallCell(h, 3.5, 3.2)).toEqual({ side: "n", at: 1 });
    expect(nearestWallCell(h, 6.3, 4.5)).toEqual({ side: "l", at: 1 });
    expect(nearestWallCell(h, 4, 4.5)).toBeNull();
  });

  it("porta: põe fechada, abre, tira; com o outro tipo, troca", () => {
    let h = toggleOpening(casa(), "n", 2, "porta");
    expect(h.openings).toEqual([{ side: "n", at: 2, kind: "porta" }]);
    h = toggleOpening(h, "n", 2, "porta");
    expect(h.openings).toEqual([{ side: "n", at: 2, kind: "porta", aberta: true }]);
    h = toggleOpening(h, "n", 2, "porta");
    expect(h.openings).toEqual([]);
    h = toggleOpening(h, "n", 2, "porta");
    h = toggleOpening(h, "n", 2, "janela");
    expect(h.openings).toEqual([{ side: "n", at: 2, kind: "janela" }]);
    h = toggleOpening(h, "n", 2, "janela");
    expect(h.openings).toEqual([]);
  });
});

describe("wallsForMesa", () => {
  it("paredes em quadrados, com a porta separada", () => {
    const w = wallsForMesa(casa({ openings: [{ side: "o", at: 1, kind: "porta" }] }));
    expect(w.filter((x) => x.kind === "porta")).toEqual([{ kind: "porta", aberta: false, points: [[2, 4], [2, 5]] }]);
    expect(w.filter((x) => x.kind === "parede")).toHaveLength(5);
  });
});

describe("medidas e telhados", () => {
  const casa = (extra: Partial<House> = {}): House => ({ id: 1, x: 0, y: 0, w: 4, h: 2, floor: "madeira", roof: "palha", openings: [], ...extra });

  it("sem medidas, valem as padrão", () => {
    const d = houseDims(casa());
    expect(d.wallHeight).toBe(HOUSE_DEFAULTS.wallHeight);
    expect(d.roofShape).toBe("quatro");
    expect(d.ridge).toBeGreaterThan(d.wallHeight);
  });

  it("a cumeeira sobe com a inclinação e com a largura do lado curto", () => {
    expect(houseDims(casa({ roofPitch: 45 })).ridge).toBeGreaterThan(houseDims(casa({ roofPitch: 20 })).ridge);
    expect(houseDims(casa({ h: 4 })).ridge).toBeGreaterThan(houseDims(casa()).ridge);
    // 45°: sobe o mesmo que o meio do lado curto mais o beiral (em metros).
    expect(houseDims(casa({ roofPitch: 45, eave: 0 })).rise).toBeCloseTo(1.5);
  });

  it("laje é baixa (só a mureta) e tem um plano só", () => {
    expect(houseDims(casa({ roofShape: "laje" })).rise).toBeCloseTo(0.3);
    expect(roofPlanes("laje", 0, 0, 4, 2)).toHaveLength(1);
  });

  it("duas águas: dois planos pelos lados compridos, cumeeira no meio", () => {
    const deitada = gableRoof(0, 0, 4, 2);
    expect(deitada.map((p) => p.side)).toEqual(["n", "s"]);
    expect(deitada[0]!.points).toContain(1);
    const em_pe = gableRoof(0, 0, 2, 4);
    expect(em_pe.map((p) => p.side)).toEqual(["o", "l"]);
  });
});
