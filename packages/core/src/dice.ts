// Rolagem de dados: interpreta a fórmula e sorteia. O sorteio de verdade acontece no servidor
// (rota /api/rolar, com crypto); o navegador só mostra o resultado gravado.
//
// Fórmulas aceitas: "1d20+5", "2d20kh1 + 4", "4d6dl1", "1d6 x 3", "1d20 / 2", "(1d8+2)*2", "d%", "1d6!",
// "5d10>=8", "6d6!>=5 + 1".
// kh/kl = manter os N maiores/menores; dh/dl = descartar os N maiores/menores. "x" ou "*" multiplica;
// "/" divide e arredonda para baixo. "!" explode: o maior valor rola mais um dado, que soma (e pode explodir de novo).
// ">=8" (ou ">", "<=", "<") conta sucessos: o grupo vale quantos dados passaram, não a soma.

export interface RolledDie {
  value: number;
  sides: number;
  /** Fora da soma (kh/kl/dh/dl). */
  discarded?: boolean;
  /** Veio de uma explosão (o dado anterior tirou o máximo). */
  exploded?: boolean;
  /** Numa contagem de sucessos (5d10>=8): este dado passou. */
  success?: boolean;
}

export interface RollResult {
  /** Fórmula normalizada para mostrar ("2d20kh1 + 5"). */
  formula: string;
  total: number;
  dice: RolledDie[];
  /** Total menos o que veio dos dados (o "+ 5" do cartão). */
  modifier: number;
  /** Com contagem de sucessos: quantos dados passaram (somando todos os grupos de contagem). */
  successes?: number;
  critical?: { kind: "success" | "failure"; label: string };
}

export class DiceError extends Error {}

const MAX_DICE = 100;
/** Dados a mais por explosão, na rolagem toda (um d2 que explode não pode girar para sempre). */
const MAX_EXPLODED = 100;
const MAX_SIDES = 1000;
const MAX_LENGTH = 120;

type Random = (sides: number) => number;
const defaultRandom: Random = (sides) => 1 + Math.floor(Math.random() * sides);

/** Rola a fórmula. `random(sides)` deve devolver um inteiro de 1 a sides (no servidor, crypto.randomInt). */
/** `critSides`: o dado principal da campanha (20 = d20); com um dado desse sozinho, o maior é crítico e o 1, falha. */
export function roll(input: string, random: Random = defaultRandom, { critSides = 20 }: { critSides?: number } = {}): RollResult {
  const source = input.toLowerCase().replace(/\s+/g, " ").trim();
  if (!source) throw new DiceError("Escreva uma fórmula, como 1d20+5.");
  if (source.length > MAX_LENGTH) throw new DiceError("Fórmula longa demais.");
  // "1d20 5" é erro de digitação, não "1d205".
  if (/\d\s+\d/.test(source)) throw new DiceError("Falta um sinal entre os números.");

  const s = source.replace(/\s+/g, "");
  let pos = 0;
  const dice: RolledDie[] = [];
  let totalDiceGroups = 0;
  let mainKept: number[] | null = null;
  let diceCount = 0;
  let explodedCount = 0;
  let successes: number | null = null;
  let poolDiceSum = 0;

  const peek = () => s[pos];
  const eat = (c: string) => {
    if (s[pos] === c) {
      pos++;
      return true;
    }
    return false;
  };
  const number = () => {
    const start = pos;
    while (pos < s.length && /\d/.test(s[pos]!)) pos++;
    return start === pos ? null : Number(s.slice(start, pos));
  };

  function factor(): { value: number; text: string } {
    if (eat("(")) {
      const inner = expr();
      if (!eat(")")) throw new DiceError("Falta fechar o parêntese.");
      return { value: inner.value, text: `(${inner.text})` };
    }
    if (eat("-")) {
      const f = factor();
      return { value: -f.value, text: `-${f.text}` };
    }
    const start = pos;
    const count = number();
    if (peek() === "d") {
      pos++;
      let sides: number | null;
      if (eat("%")) sides = 100;
      else sides = number();
      if (sides === null) throw new DiceError("Falta o número de lados do dado (ex.: d20).");
      const n = count ?? 1;
      if (n < 1 || n > MAX_DICE) throw new DiceError(`De 1 a ${MAX_DICE} dados por vez.`);
      if (sides < 2 || sides > MAX_SIDES) throw new DiceError(`Dados de 2 a ${MAX_SIDES} lados.`);
      diceCount += n;
      if (diceCount > MAX_DICE) throw new DiceError(`No máximo ${MAX_DICE} dados por rolagem.`);
      const explode = eat("!");
      let mode: string | null = null;
      let k = 0;
      const m = s.slice(pos).match(/^(kh|kl|dh|dl|k|d)(\d+)/);
      if (m) {
        mode = m[1] === "k" ? "kh" : m[1] === "d" ? "dl" : m[1]!;
        k = Number(m[2]);
        pos += m[0].length;
      }
      const cmp = s.slice(pos).match(/^(>=|<=|>|<)(\d+)/);
      if (cmp) pos += cmp[0].length;
      const values: Array<{ value: number; exploded?: boolean }> = [];
      for (let i = 0; i < n; i++) {
        let v = random(sides);
        values.push({ value: v });
        while (explode && v === sides && explodedCount < MAX_EXPLODED) {
          explodedCount++;
          v = random(sides);
          values.push({ value: v, exploded: true });
        }
      }
      const total = values.length;
      if (k && (k < 1 || k > total)) throw new DiceError("Quantidade de dados para manter/descartar inválida.");
      const order = values.map((d, i) => [d.value, i] as const).sort((a, b) => a[0] - b[0]);
      const dropped = new Set<number>();
      if (mode === "kh") order.slice(0, total - k).forEach(([, i]) => dropped.add(i));
      if (mode === "kl") order.slice(k).forEach(([, i]) => dropped.add(i));
      if (mode === "dl") order.slice(0, k).forEach(([, i]) => dropped.add(i));
      if (mode === "dh") order.slice(total - k).forEach(([, i]) => dropped.add(i));
      const target = cmp ? Number(cmp[2]) : 0;
      const passes = (v: number) => (cmp?.[1] === ">=" ? v >= target : cmp?.[1] === ">" ? v > target : cmp?.[1] === "<=" ? v <= target : v < target);
      let sum = 0;
      values.forEach(({ value, exploded }, i) => {
        const discarded = dropped.has(i);
        const success = !!cmp && !discarded && passes(value);
        dice.push({ value, sides: sides!, ...(discarded ? { discarded } : {}), ...(exploded ? { exploded } : {}), ...(success ? { success } : {}) });
        if (discarded) return;
        if (cmp) {
          poolDiceSum += value;
          if (success) sum++;
        } else sum += value;
      });
      if (cmp) successes = (successes ?? 0) + sum;
      totalDiceGroups++;
      // Crítico só num dado comum sozinho (sem explosão nem contagem).
      if (sides === critSides && !cmp && total === n) mainKept = values.filter((_, i) => !dropped.has(i)).map((d) => d.value);
      return { value: sum, text: s.slice(start, pos) };
    }
    if (count === null) throw new DiceError(pos < s.length ? `Não entendi "${s[pos]}".` : "A fórmula terminou no meio.");
    return { value: count, text: String(count) };
  }

  function term(): { value: number; text: string } {
    let left = factor();
    for (;;) {
      if (eat("*") || eat("x") || eat("×")) {
        const right = factor();
        left = { value: left.value * right.value, text: `${left.text} × ${right.text}` };
      } else if (eat("/")) {
        const right = factor();
        if (right.value === 0) throw new DiceError("Divisão por zero.");
        left = { value: Math.floor(left.value / right.value), text: `${left.text} / ${right.text}` };
      } else return left;
    }
  }

  function expr(): { value: number; text: string } {
    let left = term();
    for (;;) {
      if (eat("+")) {
        const right = term();
        left = { value: left.value + right.value, text: `${left.text} + ${right.text}` };
      } else if (eat("-")) {
        const right = term();
        left = { value: left.value - right.value, text: `${left.text} - ${right.text}` };
      } else return left;
    }
  }

  const result = expr();
  if (pos !== s.length) throw new DiceError(`Não entendi "${s.slice(pos)}".`);
  if (!dice.length) throw new DiceError("Inclua ao menos um dado (ex.: 1d20).");

  // Dos dados que somam (fora da contagem de sucessos, que entra pelo número de sucessos).
  const keptSum = dice.filter((d) => !d.discarded).reduce((a, d) => a + d.value, 0) - poolDiceSum + (successes ?? 0);
  let critical: RollResult["critical"];
  const kept = mainKept as number[] | null;
  if (totalDiceGroups === 1 && kept && kept.length === 1) {
    if (kept[0] === critSides) critical = { kind: "success", label: `${critSides} natural` };
    if (kept[0] === 1) critical = { kind: "failure", label: "1 natural" };
  }
  return {
    formula: result.text,
    total: result.value,
    dice,
    modifier: result.value - keptSum,
    ...(successes !== null ? { successes } : {}),
    ...(critical ? { critical } : {}),
  };
}

// ─────────────────────────────── Faixas ───────────────────────────────

/** Faixa de resultado com os limites já em números (a ficha resolve as fórmulas antes de rolar). */
export interface ResolvedBand {
  /** Limites inclusivos; null = sem limite daquele lado. */
  de: number | null;
  ate: number | null;
  nome: string;
  cor?: string;
}

const HEX = /^#[0-9a-f]{3,8}$/i;
const limit = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);

/** Faixas vindas de fora (o pedido de rolagem), limpas: no máximo 12, nome até 40 letras, cor só em hex. */
export function sanitizeBands(raw: unknown): ResolvedBand[] {
  if (!Array.isArray(raw)) return [];
  const out: ResolvedBand[] = [];
  for (const b of raw.slice(0, 12)) {
    if (!b || typeof b !== "object") continue;
    const r = b as Record<string, unknown>;
    const nome = typeof r.nome === "string" ? r.nome.trim().slice(0, 40) : "";
    if (!nome) continue;
    out.push({ de: limit(r.de), ate: limit(r.ate), nome, ...(typeof r.cor === "string" && HEX.test(r.cor) ? { cor: r.cor } : {}) });
  }
  return out;
}

/** A primeira faixa em que o total cai, ou null. */
export function pickBand(total: number, bands: ResolvedBand[]): ResolvedBand | null {
  return bands.find((b) => (b.de === null || total >= b.de) && (b.ate === null || total <= b.ate)) ?? null;
}
