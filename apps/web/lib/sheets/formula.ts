// Fórmulas de valores da ficha (sem dados): "{nivel} * 100", "10 + {Resistência} * 2", "max(1, floor({nivel} / 2))".
// Variáveis entre chaves, sem diferença de acento ou maiúscula. Só aritmética: nada de código.

export const normKey = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "");

const FUNCS: Record<string, (...a: number[]) => number> = {
  floor: Math.floor,
  ceil: Math.ceil,
  round: Math.round,
  min: Math.min,
  max: Math.max,
  abs: Math.abs,
};

/** É fórmula (tem variável, operação ou função) ou só um número? */
export function isFormula(text: string) {
  return !/^\s*-?\d+(\.\d+)?\s*$/.test(text);
}

/**
 * Calcula a fórmula. `vars` pelo nome normalizado (normKey). Variável desconhecida vale 0.
 * Devolve null se a fórmula estiver malformada.
 */
export function evalFormula(expr: string, vars: Record<string, number>): number | null {
  const src = expr.replace(/\{([^}]*)\}/g, (_, k: string) => {
    const v = vars[normKey(k)];
    return `(${Number.isFinite(v) ? v : 0})`;
  });
  let i = 0;
  const peek = () => {
    while (src[i] === " ") i++;
    return src[i];
  };
  const fail = () => {
    throw new Error("formula");
  };
  function primary(): number {
    const c = peek();
    if (c === "(") {
      i++;
      const v = sum();
      if (peek() !== ")") fail();
      i++;
      return v;
    }
    if (c === "-") {
      i++;
      return -primary();
    }
    if (c === "+") {
      i++;
      return primary();
    }
    const num = /^\d+(?:[.,]\d+)?/.exec(src.slice(i));
    if (num) {
      i += num[0].length;
      return Number(num[0].replace(",", "."));
    }
    const name = /^[a-z]+/i.exec(src.slice(i));
    if (name && FUNCS[name[0].toLowerCase()]) {
      i += name[0].length;
      if (peek() !== "(") fail();
      i++;
      const args = [sum()];
      while (peek() === ";" || peek() === ",") {
        i++;
        args.push(sum());
      }
      if (peek() !== ")") fail();
      i++;
      return FUNCS[name[0].toLowerCase()]!(...args);
    }
    return fail();
  }
  function product(): number {
    let v = primary();
    for (;;) {
      const c = peek();
      if (c === "*" || c === "x" || c === "×") {
        i++;
        v *= primary();
      } else if (c === "/") {
        i++;
        const d = primary();
        v = d === 0 ? 0 : v / d;
      } else return v;
    }
  }
  function sum(): number {
    let v = product();
    for (;;) {
      const c = peek();
      if (c === "+") {
        i++;
        v += product();
      } else if (c === "-") {
        i++;
        v -= product();
      } else return v;
    }
  }
  try {
    const v = sum();
    if (peek() !== undefined) return null;
    return Number.isFinite(v) ? Math.round(v * 100) / 100 : null;
  } catch {
    return null;
  }
}
