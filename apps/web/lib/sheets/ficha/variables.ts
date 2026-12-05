// Variáveis que uma fórmula enxerga, conforme onde ela está na árvore: as do escopo (a raiz, ou a entrada de uma
// lista repetível, que também enxerga a raiz), as moedas e as locais do campo ({valor} no modificador, {total} no
// teste, {resultado} nas faixas). Alimenta o autocompletar do editor ao abrir uma chave.
import { findNode, scopeNodes } from "./tree";
import { hasKey, type AnyNode, type SheetNode, type SheetTemplate } from "./model";

export interface VarInfo {
  /** Como se escreve entre chaves (sublinhados são ignorados: {xp_max} = {xpmax}). */
  key: string;
  /** De onde vem ("XP · máximo"). */
  de: string;
  /** Agrupa na lista: deste campo, da ficha, de fora da lista, moedas. */
  grupo: "local" | "ficha" | "fora" | "moeda";
}

export interface ListInfo {
  /** "habilidades.custo" para soma(), maior()…; ou só "habilidades" para contar(). */
  path: string;
  de: string;
}

/** Variáveis de um conjunto de nós do mesmo escopo. */
function varsOf(nodes: AnyNode[], grupo: VarInfo["grupo"]): VarInfo[] {
  const out: VarInfo[] = [];
  for (const n of scopeNodes(nodes)) {
    if (!hasKey(n)) continue;
    const k = n.key;
    switch (n.tipo) {
      case "recurso":
        out.push({ key: k, de: `${n.label} · atual`, grupo }, { key: `${k}_max`, de: `${n.label} · máximo`, grupo });
        break;
      case "trilha":
        out.push({ key: k, de: `${n.label} · marcadas`, grupo }, { key: `${k}_max`, de: `${n.label} · total`, grupo });
        break;
      case "contador":
      case "numero":
        out.push({ key: k, de: n.label, grupo });
        if (n.max?.trim()) out.push({ key: `${k}_max`, de: `${n.label} · máximo`, grupo });
        break;
      case "atributo":
        out.push({ key: k, de: `${n.label} · total`, grupo });
        if (n.mod?.trim()) out.push({ key: `${k}_mod`, de: `${n.label} · modificador`, grupo });
        out.push({ key: `${k}_base`, de: `${n.label} · sem bônus`, grupo });
        break;
      case "pericia":
        out.push({ key: k, de: `${n.label} · valor fixo`, grupo }, { key: `${k}_marca`, de: `${n.label} · marca`, grupo });
        break;
      case "repetidor":
        out.push({ key: k, de: `${n.label} · quantas entradas`, grupo });
        break;
      case "texto":
      case "opcoes":
        out.push({ key: k, de: `${n.label} · texto`, grupo });
        break;
      case "marcador":
        out.push({ key: k, de: `${n.label} · 1 marcado, 0 não`, grupo });
        break;
      case "rolagem":
        out.push({ key: k, de: `${n.label} · parte fixa`, grupo });
        break;
      case "relogio":
        out.push({ key: k, de: `${n.label} · segmentos marcados`, grupo });
        break;
      case "dadoUso":
        out.push({ key: k, de: `${n.label} · faces do dado atual`, grupo });
        break;
      default:
        out.push({ key: k, de: n.label, grupo });
    }
  }
  return out;
}

/** Listas (repetidores) de um escopo, para soma(lista.campo) e contar(lista). */
function listsOf(nodes: AnyNode[]): ListInfo[] {
  const out: ListInfo[] = [];
  for (const n of scopeNodes(nodes)) {
    if (n.tipo !== "repetidor") continue;
    out.push({ path: n.key, de: `${n.label} (entradas)` });
    for (const c of scopeNodes(n.filhos)) if (hasKey(c) && c.tipo !== "repetidor") out.push({ path: `${n.key}.${c.key}`, de: `${n.label} · ${c.label}` });
  }
  return out;
}

/**
 * As variáveis vistas por quem está dentro de `parentId` (null: a raiz). `locals`: as do próprio campo, que vêm
 * primeiro ({valor}, {total}, {mod}, {resultado}…).
 */
export function variablesAt(t: SheetTemplate, parentId: string | null, locals: Array<{ key: string; de: string }> = []): { vars: VarInfo[]; lists: ListInfo[] } {
  const parent = parentId ? findNode(t, parentId) : null;
  const reps = parent ? (parent.node.tipo === "repetidor" ? [...parent.repeaters, parent.node] : parent.repeaters) : [];
  const vars: VarInfo[] = locals.map((l) => ({ ...l, grupo: "local" as const }));
  const lists: ListInfo[] = [];
  // De dentro para fora: a entrada mais funda, depois as de fora, depois a raiz.
  for (let i = reps.length - 1; i >= 0; i--) {
    vars.push(...varsOf(reps[i]!.filhos, i === reps.length - 1 ? "ficha" : "fora"));
    lists.push(...listsOf(reps[i]!.filhos));
  }
  vars.push(...varsOf(t.raiz, reps.length ? "fora" : "ficha"));
  lists.push(...listsOf(t.raiz));
  for (const m of t.moedas) vars.push({ key: m.sigla, de: `${m.nome} (quantidade)`, grupo: "moeda" });
  if (t.moedas.length) vars.push({ key: "dinheiro", de: `Total em ${t.moedas.find((m) => m.valor === 1)?.nome ?? t.moedas[0]!.nome}`, grupo: "moeda" });
  // Sem repetidas (a mais de dentro vale).
  const seen = new Set<string>();
  return { vars: vars.filter((v) => (seen.has(v.key.toLowerCase()) ? false : (seen.add(v.key.toLowerCase()), true))), lists };
}

/** Variáveis locais de cada campo de fórmula de um nó. */
export const LOCALS = {
  atributoMod: [{ key: "valor", de: "Valor do atributo (com bônus)" }],
  atributoTeste: [
    { key: "total", de: "Total do atributo" },
    { key: "mod", de: "Modificador (ou o total, sem modificador)" },
  ],
  pericia: [
    { key: "total", de: "Total do atributo ligado" },
    { key: "mod", de: "Modificador do atributo ligado" },
    { key: "marca", de: "Marca (0 até o máximo)" },
    { key: "bonus", de: "Bônus à mão + itens" },
  ],
  faixa: [{ key: "resultado", de: "Total da rolagem" }],
} satisfies Record<string, Array<{ key: string; de: string }>>;

/** Chaves numéricas da raiz (alvo do transbordo, o que o mestre pode dar). */
export function numericRootKeys(t: SheetTemplate): Array<{ key: string; label: string }> {
  return scopeNodes(t.raiz as SheetNode[])
    .filter((n) => n.tipo === "numero" || n.tipo === "recurso" || n.tipo === "contador" || n.tipo === "atributo" || n.tipo === "trilha")
    .map((n) => ({ key: (n as { key: string }).key, label: n.label }));
}
