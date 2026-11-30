import { describe, expect, it } from "vitest";
import { evalFormula, isFormula, normKey } from "./formula";

describe("evalFormula", () => {
  const vars = { nivel: 8, [normKey("Resistência")]: 12, forca: 5 };
  it("calcula com variáveis sem acento nem maiúscula", () => {
    expect(evalFormula("{nivel} * 100", vars)).toBe(800);
    expect(evalFormula("10 + {Resistência} * 2", vars)).toBe(34);
    expect(evalFormula("{RESISTENCIA} x 2", vars)).toBe(24);
  });
  it("tem parênteses e funções", () => {
    expect(evalFormula("max(1; floor({nivel} / 3))", vars)).toBe(2);
    expect(evalFormula("(2 + 3) * -2", vars)).toBe(-10);
  });
  it("variável que não existe vale 0; malformada é null", () => {
    expect(evalFormula("{sorte} + 1", vars)).toBe(1);
    expect(evalFormula("2 +", vars)).toBeNull();
    expect(evalFormula("alert(1)", vars)).toBeNull();
  });
  it("sabe se é só um número", () => {
    expect(isFormula("800")).toBe(false);
    expect(isFormula("{nivel}*100")).toBe(true);
  });
});
