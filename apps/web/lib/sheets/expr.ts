// Expressões da ficha: fórmulas de valores ("{nivel} * 100"), condições ("{classe} = \"Mago\" e {nivel} >= 5") e
// somas de listas ("soma(inventario.peso)"). Só aritmética, comparação e lógica: nada de código.
//
// Variáveis vão entre chaves e não ligam para acento, maiúscula, espaço ou sublinhado: {Força} = {forca},
// {xp_max} = {xp max} = {xpmax}. Variável desconhecida vale 0. Dados ("1d20") não são calculados aqui: a rolagem
// troca as variáveis por números (fillVars) e manda a fórmula para o servidor sortear.

export const normKey = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "");

export type ExprValue = number | string;

export interface ExprScope {
  /** Valor de uma variável pelo nome normalizado (normKey); undefined vale 0. */
  get(key: string): ExprValue | undefined;
  /** Valores de uma lista para soma/contar/maior/menor/media: "inventario.peso" ou só "magias" (uma por entrada). */
  list?(path: string): ExprValue[] | undefined;
}

export const scopeOf = (vars: Record<string, ExprValue>, lists: Record<string, ExprValue[]> = {}): ExprScope => ({
  get: (k) => vars[k],
  list: (p) => lists[p],
});

const MATH: Record<string, (...a: number[]) => number> = {
  floor: Math.floor,
  piso: Math.floor,
  ceil: Math.ceil,
  teto: Math.ceil,
  round: Math.round,
  arred: Math.round,
  min: Math.min,
  max: Math.max,
  abs: Math.abs,
};
const LISTS = new Set(["soma", "sum", "contar", "count", "maior", "menor", "media"]);

/** Nomes que o editor mostra como sugestão. */
export const EXPR_FUNCTIONS: Array<{ nome: string; uso: string; descricao: string }> = [
  { nome: "floor", uso: "floor(x)", descricao: "Arredonda para baixo" },
  { nome: "ceil", uso: "ceil(x)", descricao: "Arredonda para cima" },
  { nome: "round", uso: "round(x)", descricao: "Arredonda" },
  { nome: "min", uso: "min(a; b)", descricao: "O menor" },
  { nome: "max", uso: "max(a; b)", descricao: "O maior" },
  { nome: "abs", uso: "abs(x)", descricao: "Sem sinal" },
  { nome: "se", uso: "se(condição; sim; não)", descricao: "Um valor ou outro" },
  { nome: "soma", uso: "soma(lista.campo)", descricao: "Soma o campo de todas as entradas" },
  { nome: "contar", uso: "contar(lista)", descricao: "Quantas entradas (ou quantas marcadas)" },
  { nome: "maior", uso: "maior(lista.campo)", descricao: "O maior valor da lista" },
  { nome: "menor", uso: "menor(lista.campo)", descricao: "O menor valor da lista" },
  { nome: "media", uso: "media(lista.campo)", descricao: "A média da lista" },
];

class ExprError extends Error {}

const truthy = (v: ExprValue) => (typeof v === "number" ? v !== 0 : v.trim() !== "");
const asNumber = (v: ExprValue): number => {
  if (typeof v === "number") return v;
  const n = Number(v.replace(",", "."));
  if (v.trim() === "") return 0;
  if (!Number.isFinite(n)) throw new ExprError("texto em conta");
  return n;
};
// Igualdade: números como números ("5" = 5); textos sem ligar para acento e maiúscula ("mago" = "Mago").
const same = (a: ExprValue, b: ExprValue) => {
  const na = typeof a === "number" ? a : a.trim() !== "" ? Number(a.replace(",", ".")) : NaN;
  const nb = typeof b === "number" ? b : b.trim() !== "" ? Number(b.replace(",", ".")) : NaN;
  if (Number.isFinite(na) && Number.isFinite(nb)) return na === nb;
  return String(a).trim().localeCompare(String(b).trim(), "pt", { sensitivity: "base" }) === 0;
};

/**
 * Calcula a expressão. Devolve null se estiver malformada (o editor mostra o erro; a ficha mostra "—").
 * Números saem arredondados em 2 casas.
 */
export function evaluate(src: string, scope: ExprScope): ExprValue | null {
  const s = src;
  let i = 0;
  let argDepth = 0;

  const ws = () => {
    while (i < s.length && /\s/.test(s[i]!)) i++;
  };
  const peek = () => (ws(), s[i]);
  const at = (t: string) => (ws(), s.startsWith(t, i));
  const eat = (t: string) => (at(t) ? ((i += t.length), true) : false);
  // Palavra inteira (e, ou, não): não pode ser começo de outra palavra.
  const word = (w: string) => {
    ws();
    if (s.slice(i, i + w.length).toLowerCase() !== w) return false;
    const next = s[i + w.length];
    if (next && /[\p{L}\d_]/u.test(next)) return false;
    i += w.length;
    return true;
  };
  const fail = (m = "fórmula"): never => {
    throw new ExprError(m);
  };

  function expr(): ExprValue {
    return or();
  }
  function or(): ExprValue {
    let v = and();
    while (eat("||") || word("ou") || word("or")) {
      const r = and();
      v = truthy(v) || truthy(r) ? 1 : 0;
    }
    return v;
  }
  function and(): ExprValue {
    let v = not();
    while (eat("&&") || word("e") || word("and")) {
      const r = not();
      v = truthy(v) && truthy(r) ? 1 : 0;
    }
    return v;
  }
  function not(): ExprValue {
    if (word("não") || word("nao") || word("not") || (at("!") && !at("!=") && eat("!"))) return truthy(not()) ? 0 : 1;
    return compare();
  }
  function compare(): ExprValue {
    const a = sum();
    const ops = ["==", "!=", "<>", "<=", ">=", "=", "<", ">"] as const;
    for (const op of ops) {
      if (eat(op)) {
        const b = sum();
        switch (op) {
          case "==":
          case "=":
            return same(a, b) ? 1 : 0;
          case "!=":
          case "<>":
            return same(a, b) ? 0 : 1;
          case "<":
            return asNumber(a) < asNumber(b) ? 1 : 0;
          case "<=":
            return asNumber(a) <= asNumber(b) ? 1 : 0;
          case ">":
            return asNumber(a) > asNumber(b) ? 1 : 0;
          case ">=":
            return asNumber(a) >= asNumber(b) ? 1 : 0;
        }
      }
    }
    return a;
  }
  function sum(): ExprValue {
    let v = product();
    for (;;) {
      if (eat("+")) {
        const r = product();
        // Texto + texto junta ("Nível " + {nivel}); número + número soma.
        v = typeof v === "string" && typeof r === "string" ? v + r : asNumber(v) + asNumber(r);
      } else if (eat("-")) v = asNumber(v) - asNumber(product());
      else return v;
    }
  }
  function product(): ExprValue {
    let v = unary();
    for (;;) {
      if (eat("*") || eat("×") || multiplyX()) v = asNumber(v) * asNumber(unary());
      else if (eat("/")) {
        const d = asNumber(unary());
        v = d === 0 ? 0 : asNumber(v) / d;
      } else if (eat("%")) {
        const d = asNumber(unary());
        v = d === 0 ? 0 : asNumber(v) % d;
      } else return v;
    }
  }
  // "2 x 3" multiplica (como na ficha antiga); "x" colado a uma palavra não.
  function multiplyX() {
    ws();
    if ((s[i] === "x" || s[i] === "X") && !/[\p{L}\d_]/u.test(s[i + 1] ?? "")) {
      i++;
      return true;
    }
    return false;
  }
  function unary(): ExprValue {
    if (eat("-")) return -asNumber(unary());
    if (eat("+")) return asNumber(unary());
    return primary();
  }
  function primary(): ExprValue {
    const c = peek();
    if (c === undefined) return fail();
    if (c === "(") {
      i++;
      const saved = argDepth;
      argDepth = 0;
      const v = expr();
      argDepth = saved;
      if (!eat(")")) fail("parêntese");
      return v;
    }
    if (c === '"' || c === "“" || c === "'") {
      const close = c === "“" ? "”" : c;
      const end = s.indexOf(close, i + 1);
      if (end < 0) fail("aspas");
      const text = s.slice(i + 1, end);
      i = end + 1;
      return text;
    }
    if (c === "{") {
      const end = s.indexOf("}", i);
      if (end < 0) fail("chave");
      const key = normKey(s.slice(i + 1, end));
      i = end + 1;
      return scope.get(key) ?? 0;
    }
    // Vírgula decimal ("1,5") só fora dos argumentos de função, onde ela separa ("max(1, 5)").
    const num = (argDepth > 0 ? /^\d+(?:\.\d+)?/ : /^\d+(?:[.,]\d+)?/).exec(s.slice(i));
    if (num) {
      i += num[0].length;
      return Number(num[0].replace(",", "."));
    }
    const name = /^[\p{L}_][\p{L}\d_]*/u.exec(s.slice(i));
    if (name) {
      const fn = name[0].toLowerCase();
      if (fn === "sim" || fn === "verdadeiro") return (i += name[0].length), 1;
      i += name[0].length;
      if (!eat("(")) fail(`"${name[0]}" não é uma função (variáveis vão entre chaves)`);
      if (LISTS.has(fn)) return listCall(fn);
      if (fn === "se" || fn === "if") {
        const args = argList();
        if (args.length !== 3) fail("se(condição; sim; não)");
        return truthy(args[0]!) ? args[1]! : args[2]!;
      }
      const f = MATH[fn];
      if (!f) fail(`função desconhecida: ${name[0]}`);
      const args = argList();
      return f!(...args.map(asNumber));
    }
    return fail();
  }
  function argList(): ExprValue[] {
    argDepth++;
    const args = [expr()];
    while (eat(";") || eat(",")) args.push(expr());
    argDepth--;
    if (!eat(")")) fail("parêntese");
    return args;
  }
  function listCall(fn: string): ExprValue {
    ws();
    const path = /^[\p{L}\d_. ]+/u.exec(s.slice(i));
    if (!path) fail(`${fn}(lista.campo)`);
    i += path![0].length;
    if (!eat(")")) fail("parêntese");
    const key = path![0]
      .split(".")
      .map((p) => normKey(p))
      .filter(Boolean)
      .join(".");
    const values = scope.list?.(key) ?? [];
    if (fn === "contar" || fn === "count") return values.filter(truthy).length;
    const nums = values.map((v) => (typeof v === "number" ? v : Number(String(v).replace(",", ".")) || 0));
    if (fn === "soma" || fn === "sum") return nums.reduce((a, b) => a + b, 0);
    if (nums.length === 0) return 0;
    if (fn === "maior") return Math.max(...nums);
    if (fn === "menor") return Math.min(...nums);
    return nums.reduce((a, b) => a + b, 0) / nums.length;
  }

  try {
    if (!s.trim()) return null;
    const v = expr();
    if (peek() !== undefined) return null;
    if (typeof v === "number") return Number.isFinite(v) ? Math.round(v * 100) / 100 : null;
    return v;
  } catch {
    return null;
  }
}

/** Como `evaluate`, mas explica o erro (para o editor). */
export function checkExpression(src: string, scope: ExprScope = { get: () => 0, list: () => [] }): { ok: true; value: ExprValue } | { ok: false } {
  const v = evaluate(src, scope);
  return v === null ? { ok: false } : { ok: true, value: v };
}

/** Valor numérico (texto vira 0); null se a fórmula estiver malformada. */
export function evaluateNumber(src: string, scope: ExprScope): number | null {
  const v = evaluate(src, scope);
  if (v === null) return null;
  if (typeof v === "number") return v;
  const n = Number(v.replace(",", "."));
  return Number.isFinite(n) ? n : 0;
}

/** Condição (mostrar quando…): vazia é verdadeira; malformada também (para não sumir com o bloco por engano). */
export function evaluateCondition(src: string | undefined, scope: ExprScope): boolean {
  if (!src?.trim()) return true;
  const v = evaluate(src, scope);
  return v === null ? true : truthy(v);
}

/** É fórmula (tem variável, operação ou função) ou só um número? */
export function isFormula(text: string) {
  return !/^\s*-?\d+(?:[.,]\d+)?\s*$/.test(text);
}

/** Variáveis citadas numa expressão (normalizadas), para avisar das que não existem. */
export function referencedVars(src: string): string[] {
  return [...src.matchAll(/\{([^}]*)\}/g)].map((m) => normKey(m[1]!));
}

/** Tira os dados da fórmula ("1d20 + {mod}" vira "0 + {mod}"), para o valor fixo. */
export const stripDice = (f: string) => f.replace(/(?:\{[^}]+\}|(?<![\w}])\d*)d(?:\d+|%)(?:k[hl]?\d+|d[hl]?\d+|!|\s*[<>]=?\s*\d+)*/gi, "0");

/** Troca as variáveis da fórmula pelos números (mantém os dados) para mandar à mesa. Texto vira 0. */
export function fillVars(formula: string, scope: ExprScope) {
  return formula.replace(/\{([^}]*)\}/g, (_, k: string) => {
    const v = scope.get(normKey(k));
    const n = typeof v === "number" ? v : Number(String(v ?? "").replace(",", "."));
    return String(Number.isFinite(n) ? n : 0);
  });
}
