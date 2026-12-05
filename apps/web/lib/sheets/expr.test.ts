import { describe, expect, it } from "vitest";
import { evaluate, evaluateCondition, evaluateNumber, fillVars, normKey, referencedVars, scopeOf, stripDice } from "./expr";

const scope = scopeOf(
  { nivel: 8, [normKey("Resistência")]: 12, classe: "Mago", vazio: "" },
  { "inventario.peso": [2, 3.5, 1], magias: [1, 1, 1], "magias.preparada": [1, 0, 1] },
);

describe("expressões", () => {
  it("aritmética com variáveis sem acento, maiúscula ou sublinhado", () => {
    expect(evaluate("{nivel} * 100", scope)).toBe(800);
    expect(evaluate("10 + {RESISTENCIA} x 2", scope)).toBe(34);
    expect(evaluate("{Resis tência} % 5", scope)).toBe(2);
    expect(evaluate("max(1; floor({nivel} / 3))", scope)).toBe(2);
    expect(evaluate("max(1, 5)", scope)).toBe(5);
    expect(evaluate("1,5 * 2", scope)).toBe(3);
  });
  it("comparações e lógica, em português ou com símbolos", () => {
    expect(evaluate('{classe} = "mago"', scope)).toBe(1);
    expect(evaluate('{classe} == "Clérigo"', scope)).toBe(0);
    expect(evaluate('{classe} = "Mago" e {nivel} >= 5', scope)).toBe(1);
    expect(evaluate("{nivel} < 5 ou {nivel} > 7", scope)).toBe(1);
    expect(evaluate("não {vazio}", scope)).toBe(1);
    expect(evaluate("!({nivel} != 8)", scope)).toBe(1);
    expect(evaluate('se({nivel} >= 5; "veterano"; "novato")', scope)).toBe("veterano");
  });
  it("somas de listas", () => {
    expect(evaluate("soma(inventario.peso)", scope)).toBe(6.5);
    expect(evaluate("contar(magias)", scope)).toBe(3);
    expect(evaluate("contar(magias.preparada)", scope)).toBe(2);
    expect(evaluate("maior(inventario.peso) + menor(inventario.peso)", scope)).toBe(4.5);
    expect(evaluate("soma(nada.campo)", scope)).toBe(0);
  });
  it("malformada é null; condição malformada ou vazia não esconde nada", () => {
    expect(evaluate("2 +", scope)).toBeNull();
    expect(evaluate("alert(1)", scope)).toBeNull();
    expect(evaluate("nivel * 2", scope)).toBeNull();
    expect(evaluate('{classe} * 2', scope)).toBeNull();
    expect(evaluateCondition("", scope)).toBe(true);
    expect(evaluateCondition("(((", scope)).toBe(true);
    expect(evaluateCondition('{classe} = "Bardo"', scope)).toBe(false);
    expect(evaluateNumber("{classe}", scope)).toBe(0);
  });
  it("rolagens: tira os dados e troca as variáveis", () => {
    expect(stripDice("1d20 + {nivel}")).toBe("0 + {nivel}");
    expect(stripDice("2d20kh1 + 5d10>=6 + 1d6!")).toBe("0 + 0 + 0");
    expect(stripDice("{dados}d10>=8 + 4d6<3 + 3d6 > 4")).toBe("0 + 0 + 0");
    // "d" dentro do nome de uma variável não é dado.
    expect(stripDice("{ad2} + 1")).toBe("{ad2} + 1");
    expect(fillVars("1d20 + {nivel} + {classe}", scope)).toBe("1d20 + 8 + 0");
    expect(referencedVars("{Força} + {xp_max}")).toEqual(["forca", "xpmax"]);
  });
});
