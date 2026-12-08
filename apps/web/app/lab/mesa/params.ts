import type { LabParams } from "@/components/lab/mesa/LabMesa";
import { PCS } from "@/components/lab/mesa/data";

type Search = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

/** Lê modelo, papel e personagem da URL (com valores padrão para o que vier errado). */
export function labParams(q: Search): LabParams {
  const model = one(q.modelo) === "mesa" ? "mesa" : "palco";
  const role = one(q.como);
  const me = one(q.personagem);
  return {
    model,
    role: role === "jogador" || role === "espectador" ? role : "mestre",
    me: PCS.some((a) => a.id === me) ? me! : PCS[0]!.id,
  };
}
