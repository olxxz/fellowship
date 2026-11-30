/** Rótulos trocados por rolagem (dados que não existem, como o d7, usam um dado de verdade com as faces reescritas). */
export type Relabel = Record<string, (value: number) => string>;

// --- Dados que não existem ----------------------------------------------------------------------------------------
// A biblioteca só tem d4, d6, d8, d10, d12, d20 e d100. Um 1d7 cai como um d8 com as faces reescritas (1 a 7 e depois
// de novo); acima de 20 lados, um d20 com "?" em todas as faces menos a que mostra o resultado.
const HOSTS = [6, 8, 10, 12, 20];
const NATIVE = new Set([4, 6, 8, 10, 12, 20, 100]);

/** Notação da biblioteca e rótulos trocados para os dados da rolagem (até 12 dados). */
export function diceNotation(dice: Array<{ value: number; sides: number }>): { notation: string; relabel: Relabel } | null {
  const groups = new Map<number, number[]>();
  const relabel: Relabel = {};
  const hostOf = new Map<number, number>();
  for (const d of dice.slice(0, 12)) {
    let sides = d.sides;
    let value = d.value;
    if (!NATIVE.has(d.sides)) {
      const host = d.sides <= 20 ? HOSTS.find((h) => h >= d.sides)! : 20;
      const key = `d${host}`;
      // Um tipo de dado só pode ter um jeito de rotular por rolagem: o segundo dado estranho no mesmo dado fica sem animação.
      if (hostOf.has(host) && hostOf.get(host) !== d.sides) continue;
      if (!hostOf.has(host) && groups.has(host)) continue;
      hostOf.set(host, d.sides);
      if (d.sides <= 20) {
        const n = d.sides;
        relabel[key] = (v) => String(((v - 1) % n) + 1);
      } else {
        // Cada dado grande usa uma face diferente do d20 para mostrar o seu resultado.
        const shown = new Map<number, number>();
        const prev = relabel[key];
        const face = (groups.get(host)?.length ?? 0) + 1;
        shown.set(face, d.value);
        relabel[key] = (v) => (shown.has(v) ? String(shown.get(v)) : prev ? prev(v) : "?");
        value = face;
      }
      sides = host;
    } else if (hostOf.has(d.sides)) continue; // dado de verdade num tipo já reescrito nesta rolagem
    groups.set(sides, [...(groups.get(sides) ?? []), value]);
  }
  if (!groups.size) return null;
  const parts = [...groups].map(([sides, values]) => `${values.length}d${sides}`);
  return { notation: `${parts.join("+")}@${[...groups.values()].flat().join(",")}`, relabel };
}
