// Andar e mexer na árvore do modelo, sem mutar (o editor guarda o modelo em estado do React).
import { normKey } from "../expr";
import { hasKey, isContainer, type AnyNode, type RepeaterNode, type SheetNode, type SheetTemplate, type TabNode } from "./model";

export const newId = () => crypto.randomUUID().replace(/-/g, "").slice(0, 10);

/** Filhos de um nó (vazio para elementos). */
export const childrenOf = (n: AnyNode): SheetNode[] => (isContainer(n) ? n.filhos : []);

/** As abas do modelo; sem abas, uma aba implícita com tudo (id ""). */
export function tabsOf(t: SheetTemplate): TabNode[] {
  const first = t.raiz[0];
  if (first && first.tipo === "aba") return t.raiz as TabNode[];
  return [{ tipo: "aba", id: "", label: "Ficha", filhos: t.raiz as SheetNode[] }];
}

export const hasTabs = (t: SheetTemplate) => t.raiz[0]?.tipo === "aba";

export interface Visit {
  node: AnyNode;
  parent: AnyNode | null;
  /** Repetidores por onde passou (de fora para dentro): define o escopo das variáveis. */
  repeaters: RepeaterNode[];
  depth: number;
}

/** Visita todos os nós, em ordem (pais antes dos filhos). Devolver false pula os filhos. */
export function walk(t: SheetTemplate, fn: (v: Visit) => void | false) {
  const go = (nodes: AnyNode[], parent: AnyNode | null, repeaters: RepeaterNode[], depth: number) => {
    for (const node of nodes) {
      if (fn({ node, parent, repeaters, depth }) === false) continue;
      if (isContainer(node)) go(node.filhos, node, node.tipo === "repetidor" ? [...repeaters, node] : repeaters, depth + 1);
    }
  };
  go(t.raiz, null, [], 0);
}

export function allNodes(t: SheetTemplate): Visit[] {
  const out: Visit[] = [];
  walk(t, (v) => void out.push(v));
  return out;
}

export function findNode(t: SheetTemplate, id: string): Visit | null {
  let found: Visit | null = null;
  walk(t, (v) => {
    if (found) return false;
    if (v.node.id === id) found = v;
  });
  return found;
}

/**
 * Nós do mesmo escopo de variáveis: entra em grupos e abas, mas não em repetidores (as chaves de dentro valem só
 * na entrada). O repetidor em si aparece (a chave dele é a lista).
 */
export function scopeNodes(nodes: AnyNode[]): SheetNode[] {
  const out: SheetNode[] = [];
  const go = (list: AnyNode[]) => {
    for (const n of list) {
      if (n.tipo === "aba" || n.tipo === "grupo") {
        if (n.tipo === "grupo") out.push(n);
        go(n.filhos);
      } else out.push(n);
    }
  };
  go(nodes);
  return out;
}

/** O nó com esta chave no escopo (raiz, ou dentro de um repetidor). */
export function nodeByKey(nodes: AnyNode[], key: string): SheetNode | undefined {
  const k = normKey(key);
  return scopeNodes(nodes).find((n) => hasKey(n) && normKey(n.key) === k);
}

/** Troca um nó (pelo id) pelo que `fn` devolver; null remove. */
export function mapNode(t: SheetTemplate, id: string, fn: (n: AnyNode) => AnyNode | null): SheetTemplate {
  const go = <T extends AnyNode>(nodes: T[]): T[] =>
    nodes.flatMap((n) => {
      if (n.id === id) {
        const r = fn(n);
        return r ? [r as T] : [];
      }
      return isContainer(n) ? [{ ...n, filhos: go(n.filhos) } as T] : [n];
    });
  return { ...t, raiz: go(t.raiz) };
}

export const removeNode = (t: SheetTemplate, id: string) => mapNode(t, id, () => null);

/**
 * Põe `node` dentro de `parentId` (null = raiz) na posição `index` (fim se omitido). Se o nó já existe na árvore,
 * ele é movido. Não deixa pôr um nó dentro dele mesmo.
 */
export function insertNode(t: SheetTemplate, node: AnyNode, parentId: string | null, index?: number): SheetTemplate {
  if (parentId && (parentId === node.id || containsId(node, parentId))) return t;
  const base = findNode(t, node.id) ? removeNode(t, node.id) : t;
  const put = <T,>(list: T[]) => {
    const copy = [...list];
    copy.splice(index === undefined ? copy.length : Math.max(0, Math.min(index, copy.length)), 0, node as T);
    return copy;
  };
  if (parentId === null) return { ...base, raiz: put(base.raiz) };
  return mapNode(base, parentId, (p) => (isContainer(p) ? ({ ...p, filhos: put(p.filhos) } as AnyNode) : p));
}

function containsId(node: AnyNode, id: string): boolean {
  return childrenOf(node).some((c) => c.id === id || containsId(c, id));
}

/** Pai e posição de um nó. */
export function locate(t: SheetTemplate, id: string): { parentId: string | null; index: number } | null {
  const v = findNode(t, id);
  if (!v) return null;
  const siblings = v.parent ? childrenOf(v.parent) : t.raiz;
  return { parentId: v.parent?.id ?? null, index: (siblings as AnyNode[]).findIndex((n) => n.id === id) };
}

/** Sobe ou desce entre os irmãos. */
export function moveSibling(t: SheetTemplate, id: string, delta: number): SheetTemplate {
  const at = locate(t, id);
  const v = findNode(t, id);
  if (!at || !v) return t;
  return insertNode(t, v.node, at.parentId, at.index + delta);
}

/** Cópia com ids novos (e chaves novas, para não repetir variáveis). */
export function cloneNode(n: AnyNode, takenKeys: Set<string>): AnyNode {
  const copy = structuredClone(n) as AnyNode;
  // Dentro de uma lista repetível o escopo é outro: as chaves de lá não colidem com as de fora.
  const fix = (x: AnyNode, taken: Set<string> | null) => {
    x.id = newId();
    if (hasKey(x) && taken) x.key = uniqueKey(x.key, taken);
    childrenOf(x).forEach((c) => fix(c, x.tipo === "repetidor" ? null : taken));
  };
  fix(copy, takenKeys);
  return copy;
}

/** Chave livre a partir de um nome ("Força" → "forca", "forca2"…). */
export function uniqueKey(base: string, taken: Set<string>): string {
  const root = normKey(base) || "campo";
  let k = root;
  for (let n = 2; taken.has(k); n++) k = `${root}${n}`;
  taken.add(k);
  return k;
}

/** Chaves já usadas no mesmo escopo de um nó (para criar um nó novo ali sem repetir). */
export function keysInScope(t: SheetTemplate, parentId: string | null): Set<string> {
  const parent = parentId ? findNode(t, parentId) : null;
  // O escopo é o repetidor mais próximo (ou a raiz).
  const rep = parent ? (parent.node.tipo === "repetidor" ? parent.node : parent.repeaters.at(-1)) : undefined;
  const nodes = rep ? rep.filhos : t.raiz;
  const keys = new Set<string>();
  for (const n of scopeNodes(nodes)) if (hasKey(n)) keys.add(normKey(n.key));
  return keys;
}
