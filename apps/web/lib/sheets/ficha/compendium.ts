// Entrada do compêndio (uma habilidade, perícia, magia…) virando uma entrada de lista da ficha: cada campo da lista
// pega o dado do compêndio com o mesmo nome de variável (ou um nome parecido: "formula" pega a "rolagem").
import { normKey } from "../expr";
import type { RepeaterNode, Value } from "./model";
import { scopeNodes } from "./tree";

export interface CompendiumLike {
  name: string;
  summary?: string | null;
  body?: string | null;
  data?: Record<string, unknown> | null;
}

/** Nomes que querem dizer a mesma coisa (a chave do campo da ficha → as chaves que servem no compêndio). */
const ALIASES: Record<string, string[]> = {
  nome: ["titulo", "name"],
  descricao: ["resumo", "efeito", "texto", "detalhes", "summary", "body"],
  efeito: ["descricao", "resumo", "summary"],
  rolagem: ["formula", "teste", "dano", "dado"],
  formula: ["rolagem", "teste", "dano"],
  teste: ["rolagem", "formula"],
  dano: ["rolagem", "formula"],
  custo: ["preco", "valor"],
  nivel: ["grau", "circulo", "rank"],
  atributo: ["atributoligado"],
  tipo: ["categoria"],
};

/** O primeiro número de um texto ("2 SP" → 2, "-1" → -1), ou null. */
function leadingNumber(v: unknown): number | null {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v !== "string") return null;
  const m = v.replace(",", ".").match(/-?\d+(?:\.\d+)?/);
  return m ? Number(m[0]) : null;
}

/** Os valores de uma entrada nova da lista `rep`, preenchidos com o que a entrada do compêndio tem. */
export function entryFromCompendium(rep: RepeaterNode, e: CompendiumLike): Record<string, Value> {
  const source = new Map<string, unknown>();
  for (const [k, v] of Object.entries(e.data ?? {})) if (typeof v === "string" || typeof v === "number") source.set(normKey(k), v);
  source.set("nome", e.name);
  if (e.summary?.trim()) source.set("summary", e.summary.trim());
  if (e.body?.trim()) source.set("body", e.body.trim());
  const pick = (key: string): unknown => {
    const k = normKey(key);
    if (source.has(k)) return source.get(k);
    for (const alt of ALIASES[k] ?? []) if (source.has(alt)) return source.get(alt);
    return undefined;
  };

  const out: Record<string, Value> = {};
  const fields = scopeNodes(rep.filhos);
  let named = fields.some((n) => "key" in n && normKey(n.key) === "nome");
  for (const n of fields) {
    if (!("key" in n)) continue;
    let v = pick(n.key);
    // Sem um campo "nome", o primeiro texto da lista recebe o nome (é o título do cartão).
    if (v === undefined && !named && n.tipo === "texto") {
      v = e.name;
      named = true;
    }
    if (v === undefined || v === "") continue;
    switch (n.tipo) {
      case "texto":
      case "opcoes":
        out[n.id] = String(v).slice(0, n.tipo === "texto" && n.varias ? 4000 : 300);
        break;
      case "numero":
      case "contador": {
        const x = leadingNumber(v);
        if (x !== null) out[n.id] = x;
        break;
      }
      case "rolagem":
        // Com fórmula no modelo, a lista já sabe rolar; sem ela, cada entrada guarda a sua.
        if (!n.formula.trim()) out[n.id] = String(v).slice(0, 200);
        break;
      default:
        break;
    }
  }
  return out;
}
