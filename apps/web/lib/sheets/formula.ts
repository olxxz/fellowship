// Fórmulas de valores da ficha (sem dados). O motor de verdade está em ./expr (comparações, textos, listas); aqui
// fica a forma curta usada pelas telas antigas: só números.
import { evaluateNumber, isFormula, normKey, scopeOf } from "./expr";

export { isFormula, normKey };

/**
 * Calcula a fórmula. `vars` pelo nome normalizado (normKey). Variável desconhecida vale 0.
 * Devolve null se a fórmula estiver malformada.
 */
export function evalFormula(expr: string, vars: Record<string, number>): number | null {
  return evaluateNumber(expr, scopeOf(vars));
}
