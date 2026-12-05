// Nós novos para o editor, já com valores que funcionam (um recurso nasce com cor e barra, uma perícia com
// rolagem), e operações de estrutura que o editor usa: pôr abas, tirar abas, mover para outro lugar.
import { normKey } from "../expr";
import { DEFAULT_SLOTS } from "../equipment";
import { NODE_TYPES, type NodeType, type SheetNode, type SheetTemplate, type TabNode } from "./model";
import { normalizeTemplate } from "./normalize";
import { findNode, insertNode, keysInScope, newId, uniqueKey } from "./tree";

export function makeNode(tipo: NodeType, t: SheetTemplate, parentId: string | null): SheetNode {
  const label = NODE_TYPES[tipo].nome;
  const id = newId();
  const key = uniqueKey(normKey(label) || "campo", keysInScope(t, parentId));
  const base = { id, label, key };
  switch (tipo) {
    case "grupo":
      return { tipo, id, label: "Grupo", colunas: 2, filhos: [] };
    case "repetidor":
      return { ...base, tipo, label: "Lista", key: uniqueKey("lista", keysInScope(t, parentId)), item: "Entrada", exibir: "cartoes", filhos: [{ tipo: "texto", id: newId(), key: "nome", label: "Nome" }] };
    case "texto":
      return { ...base, tipo };
    case "numero":
      return { ...base, tipo, padrao: 0 };
    case "formula":
      return { ...base, tipo, formula: "" };
    case "opcoes":
      return { ...base, tipo, opcoes: ["Primeira", "Segunda"] };
    case "marcador":
      return { ...base, tipo };
    case "rolagem":
      return { ...base, tipo, formula: "1d20" };
    case "recurso":
      return { ...base, tipo, label: "Vida", key: uniqueKey("vida", keysInScope(t, parentId)), cor: "#e5534b", aparencia: { tipo: "barra" } };
    case "trilha":
      return { ...base, tipo, max: "3", cor: "#8e8cd8", aparencia: { tipo: "icones", icone: { nome: "circulo" } } };
    case "contador":
      return { ...base, tipo, min: "0", cor: "#d4a72c", aparencia: { tipo: "numero" } };
    case "relogio":
      return { ...base, tipo, segmentos: 4, cor: "#d4a72c" };
    case "dadoUso":
      return { ...base, tipo, faces: [12, 10, 8, 6, 4], cor: "#5b8def" };
    case "atributo":
      return { ...base, tipo, padrao: 10, teste: "1d20 + {total}" };
    case "pericia":
      return { ...base, tipo, niveis: 1, rotuloMarca: "Treinado", formula: "1d20 + {mod} + {marca} * 2" };
    case "imagem":
      return { tipo, id, label: "Imagem" };
    case "aviso":
      return { tipo, id, label: "Regra", texto: "" };
    case "inventario":
    case "corpo":
    case "armas":
    case "notas":
      return { tipo, id, label };
  }
}

/** Os especiais já usados (só um de cada por ficha). */
export function usedSingletons(t: SheetTemplate): Set<NodeType> {
  const used = new Set<NodeType>();
  const go = (nodes: Array<SheetNode | TabNode>) => {
    for (const n of nodes) {
      if (n.tipo === "inventario" || n.tipo === "corpo" || n.tipo === "armas" || n.tipo === "notas") used.add(n.tipo);
      if ("filhos" in n) go(n.filhos);
    }
  };
  go(t.raiz);
  return used;
}

/** Acrescenta o nó e, se for o corpo e a ficha não tiver encaixes, põe os encaixes padrão. */
export function addNode(t: SheetTemplate, node: SheetNode, parentId: string | null): SheetTemplate {
  const next = insertNode(t, node, parentId);
  return node.tipo === "corpo" && next.slots.length === 0 ? { ...next, slots: DEFAULT_SLOTS.map((s) => ({ ...s })) } : next;
}

/** Divide a ficha em abas: o que existe vai para a primeira. */
export function splitIntoTabs(t: SheetTemplate): SheetTemplate {
  if (t.raiz[0]?.tipo === "aba") return t;
  return { ...t, raiz: [{ tipo: "aba", id: newId(), label: "Ficha", filhos: t.raiz as SheetNode[] }] };
}

/** Junta as abas numa página só (na ordem das abas). */
export function mergeTabs(t: SheetTemplate): SheetTemplate {
  if (t.raiz[0]?.tipo !== "aba") return t;
  return { ...t, raiz: (t.raiz as TabNode[]).flatMap((tab) => tab.filhos) };
}

export function newTab(t: SheetTemplate, label = "Aba"): { t: SheetTemplate; id: string } {
  const id = newId();
  return { t: { ...t, raiz: [...(t.raiz as TabNode[]), { tipo: "aba", id, label, filhos: [] }] }, id };
}

/** Move para dentro de outro recipiente (ou da raiz) e acerta chaves que passaram a repetir no novo escopo. */
export function moveInto(t: SheetTemplate, id: string, parentId: string | null): SheetTemplate {
  const found = findNode(t, id);
  return found ? normalizeTemplate(insertNode(t, found.node, parentId)) : t;
}
