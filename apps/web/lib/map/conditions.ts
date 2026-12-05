// Condições de um personagem ou token (caído, envenenado…): o banco guarda só o nome curto; aqui ficam o nome para
// mostrar, o ícone e a cor. Nome que não está na lista aparece como texto (uma condição criada por outra versão).
import type { IconName } from "@fellowship/ui";

export interface ConditionInfo {
  id: string;
  nome: string;
  icon: IconName;
  cor: string;
}

export const CONDITIONS: ConditionInfo[] = [
  { id: "caido", nome: "Caído", icon: "fall", cor: "#c8a14a" },
  { id: "envenenado", nome: "Envenenado", icon: "potion", cor: "#6dbb5a" },
  { id: "atordoado", nome: "Atordoado", icon: "sparkle", cor: "#e3c34d" },
  { id: "inconsciente", nome: "Inconsciente", icon: "moon", cor: "#6a7fd6" },
  { id: "sangrando", nome: "Sangrando", icon: "drop", cor: "#d64545" },
  { id: "queimando", nome: "Queimando", icon: "flame", cor: "#e8743b" },
  { id: "amedrontado", nome: "Amedrontado", icon: "ghost", cor: "#9a7fd1" },
  { id: "enfeiticado", nome: "Enfeitiçado", icon: "heart", cor: "#d66a9a" },
  { id: "cego", nome: "Cego", icon: "eyeOff", cor: "#9b9ba5" },
  { id: "surdo", nome: "Surdo", icon: "micOff", cor: "#9b9ba5" },
  { id: "agarrado", nome: "Agarrado", icon: "claw", cor: "#c27b4a" },
  { id: "contido", nome: "Contido", icon: "lock", cor: "#8d8d96" },
  { id: "paralisado", nome: "Paralisado", icon: "anchor", cor: "#7d9bb0" },
  { id: "petrificado", nome: "Petrificado", icon: "mountain", cor: "#8a8a8a" },
  { id: "exausto", nome: "Exausto", icon: "clock", cor: "#b08a5a" },
  { id: "invisivel", nome: "Invisível", icon: "eye", cor: "#7fc4d8" },
  { id: "concentrado", nome: "Concentrado", icon: "target", cor: "#5aa0e0" },
  { id: "abencoado", nome: "Abençoado", icon: "sun", cor: "#f0d264" },
  { id: "marcado", nome: "Marcado", icon: "flag", cor: "#e05a5a" },
];

const BY_ID = new Map(CONDITIONS.map((c) => [c.id, c]));

/** A condição pelo nome curto; desconhecida vira um marcador com o próprio nome. */
export function conditionInfo(id: string): ConditionInfo {
  return BY_ID.get(id) ?? { id, nome: id.charAt(0).toUpperCase() + id.slice(1).replace(/[-_]/g, " "), icon: "flag", cor: "#9b9ba5" };
}

/** O banco aceita até 12 condições por personagem ou token. */
export const MAX_CONDITIONS = 12;

/** Liga ou desliga uma condição na lista (sem passar do limite). */
export function toggleCondition(list: readonly string[], id: string): string[] {
  if (list.includes(id)) return list.filter((x) => x !== id);
  return list.length >= MAX_CONDITIONS ? [...list] : [...list, id].sort();
}
