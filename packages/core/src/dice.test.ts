import { describe, expect, it } from "vitest";
import { DiceError, roll } from "./dice";

/** Sorteio previsível: devolve os valores em sequência. */
const seq = (...values: number[]) => {
  let i = 0;
  return () => values[i++ % values.length]!;
};

describe("roll", () => {
  it("soma dados e modificadores", () => {
    const r = roll("1d20 + 5", seq(12));
    expect(r).toMatchObject({ total: 17, modifier: 5, formula: "1d20 + 5" });
    expect(r.dice).toEqual([{ value: 12, sides: 20 }]);
  });

  it("vantagem: mantém o maior; 4d6 descartando o menor", () => {
    const adv = roll("2d20kh1+3", seq(7, 15));
    expect(adv.total).toBe(18);
    expect(adv.dice).toEqual([{ value: 7, sides: 20, discarded: true }, { value: 15, sides: 20 }]);
    expect(roll("4d6dl1", seq(1, 4, 6, 3)).total).toBe(13);
    expect(roll("2d20kl1", seq(7, 15)).total).toBe(7);
  });

  it("multiplica (x ou *) e divide arredondando para baixo, com parênteses", () => {
    expect(roll("1d6 x 3", seq(4)).total).toBe(12);
    expect(roll("1d20 / 2", seq(7)).total).toBe(3);
    expect(roll("(1d8+2)*2", seq(5)).total).toBe(14);
    expect(roll("d%", seq(42)).total).toBe(42);
  });

  it("marca 20 e 1 naturais num único d20", () => {
    expect(roll("1d20+2", seq(20)).critical).toEqual({ kind: "success", label: "20 natural" });
    expect(roll("1d20+2", seq(1)).critical).toEqual({ kind: "failure", label: "1 natural" });
    expect(roll("2d20kh1", seq(20, 3)).critical?.kind).toBe("success");
    expect(roll("1d20+1d4", seq(20, 2)).critical).toBeUndefined();
  });

  it("explode: o máximo rola mais um dado, em cadeia", () => {
    const r = roll("1d6! + 1", seq(6, 6, 2));
    expect(r.total).toBe(15);
    expect(r.modifier).toBe(1);
    expect(r.dice).toEqual([{ value: 6, sides: 6 }, { value: 6, sides: 6, exploded: true }, { value: 2, sides: 6, exploded: true }]);
    expect(roll("2d6!", seq(3, 4)).dice).toHaveLength(2);
    // Sorteio que sempre dá o máximo para no limite de dados extras.
    expect(roll("1d6!", () => 6).dice.length).toBeLessThanOrEqual(101);
  });

  it("conta sucessos: o grupo vale quantos dados passaram", () => {
    const r = roll("5d10>=8", seq(8, 3, 10, 7, 9));
    expect(r.total).toBe(3);
    expect(r.successes).toBe(3);
    expect(r.modifier).toBe(0);
    expect(r.dice.filter((d) => d.success).map((d) => d.value)).toEqual([8, 10, 9]);
    expect(roll("4d6<3 + 1", seq(1, 2, 3, 6))).toMatchObject({ total: 3, successes: 2, modifier: 1 });
    expect(roll("3d6>4", seq(4, 5, 6)).total).toBe(2);
    expect(roll("3d6<=2", seq(1, 2, 3)).total).toBe(2);
    // Com explosão: o dado extra também conta.
    expect(roll("2d10!>=8", seq(10, 9, 2)).total).toBe(2);
    expect(roll("5d10>=8", seq(10, 10, 10, 10, 10)).critical).toBeUndefined();
  });

  it("explosão e contagem com manter/descartar", () => {
    const r = roll("3d6kh2>=5", seq(5, 2, 6));
    expect(r.total).toBe(2);
    expect(r.dice.find((d) => d.value === 2)?.discarded).toBe(true);
  });

  it("recusa fórmulas inválidas ou exageradas", () => {
    for (const bad of ["", "1d20 5", "abc", "1d", "1d20+", "101d6", "1d1", "(1d6", "1d6/0", "2d6kh3", "10"]) {
      expect(() => roll(bad, seq(1)), bad).toThrow(DiceError);
    }
  });
});

describe("dado principal da campanha", () => {
  it("o crítico segue o dado escolhido (d6 sozinho: 6 é crítico)", () => {
    expect(roll("1d6+2", () => 6, { critSides: 6 }).critical).toEqual({ kind: "success", label: "6 natural" });
    expect(roll("1d6", () => 1, { critSides: 6 }).critical).toEqual({ kind: "failure", label: "1 natural" });
    expect(roll("1d20", () => 20, { critSides: 6 }).critical).toBeUndefined();
    expect(roll("1d20", () => 20).critical?.label).toBe("20 natural");
  });
});

describe("faixas", () => {
  it("escolhe a primeira em que o total cai, com limites abertos", async () => {
    const { pickBand, sanitizeBands } = await import("./dice");
    const bands = sanitizeBands([
      { de: null, ate: 6, nome: "Não" },
      { de: 7, ate: 9, nome: "Sim, mas", cor: "#d4a72c" },
      { de: 10, ate: null, nome: "Sim" },
    ]);
    expect(pickBand(3, bands)?.nome).toBe("Não");
    expect(pickBand(8, bands)).toMatchObject({ nome: "Sim, mas", cor: "#d4a72c" });
    expect(pickBand(12, bands)?.nome).toBe("Sim");
    expect(pickBand(5, [])).toBeNull();
  });

  it("limpa o que vem de fora", async () => {
    const { sanitizeBands } = await import("./dice");
    expect(sanitizeBands("x")).toEqual([]);
    expect(sanitizeBands([{ nome: "" }, null, { nome: "A", de: "3", cor: "red" }])).toEqual([{ de: null, ate: null, nome: "A" }]);
    expect(sanitizeBands(Array.from({ length: 20 }, (_, i) => ({ nome: `F${i}` })))).toHaveLength(12);
  });
});
