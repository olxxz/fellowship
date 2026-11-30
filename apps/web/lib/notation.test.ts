import { describe, expect, it } from "vitest";
import { diceNotation } from "./diceNotation";

describe("dados que não existem", () => {
  it("1d7 cai como d8 com as faces 1 a 7 e o 8 vira 1", () => {
    const r = diceNotation([{ value: 5, sides: 7 }])!;
    expect(r.notation).toBe("1d8@5");
    expect([1, 7, 8].map(r.relabel.d8!)).toEqual(["1", "7", "1"]);
  });
  it("1d3 num d6 (1 2 3 1 2 3) e 1d30 num d20 com o resultado numa face", () => {
    expect(diceNotation([{ value: 2, sides: 3 }])!.notation).toBe("1d6@2");
    const big = diceNotation([{ value: 27, sides: 30 }])!;
    expect(big.notation).toBe("1d20@1");
    expect(big.relabel.d20!(1)).toBe("27");
    expect(big.relabel.d20!(5)).toBe("?");
  });
  it("dados normais não mudam", () => {
    expect(diceNotation([{ value: 17, sides: 20 }, { value: 3, sides: 6 }])).toEqual({ notation: "1d20+1d6@17,3", relabel: {} });
  });
  it("d100 cai como dois dados: dezenas e unidades", () => {
    expect(diceNotation([{ value: 83, sides: 100 }])!.notation).toBe("1d100+1d10@80,3");
    expect(diceNotation([{ value: 100, sides: 100 }])!.notation).toBe("1d100+1d10@100,10");
    expect(diceNotation([{ value: 7, sides: 100 }])!.notation).toBe("1d100+1d10@100,7");
    expect(diceNotation([{ value: 30, sides: 100 }])!.notation).toBe("1d100+1d10@30,10");
  });
});
