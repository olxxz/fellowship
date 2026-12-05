import type { RollPayload } from "@fellowship/db";

/** O resultado em texto curto: "17", "3 sucessos", "8 (Sim, mas)". Usado no balão da Mesa e nos avisos. */
export function rollResultText(r: Pick<RollPayload, "total" | "successes" | "faixa">): string {
  const count = r.successes !== undefined ? ` ${r.total === 1 ? "sucesso" : "sucessos"}` : "";
  return `${r.total}${count}${r.faixa ? ` (${r.faixa.nome})` : ""}`;
}
