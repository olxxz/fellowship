// Cálculo da ficha: valores de cada elemento (com os bônus dos itens, se a automação estiver ligada), máximos,
// modificadores, fórmulas e as variáveis de cada escopo (a raiz e cada entrada de lista repetível).
import { evaluateNumber, normKey, stripDice, type ExprScope, type ExprValue } from "../expr";
import { itemBonuses, describeSources } from "../inventory";
import { scopeNodes } from "./tree";
import type { AttributeValue, Entry, ResourceValue, SheetNode, SheetTemplate, SheetValues, SkillValue, Value } from "./model";

export interface NodeCalc {
  /** O valor que a ficha mostra (total do atributo, resultado da fórmula, atual do recurso…). */
  valor: number;
  /** Máximo (recurso, trilha, contador). */
  max?: number;
  min?: number;
  /** Modificador (atributo). */
  mod?: number | null;
  /** Quanto veio dos itens, e de quais. */
  bonus?: number;
  fontes?: string;
  /** O máximo é a fórmula do modelo (o jogador não muda). */
  travado?: boolean;
  /** A fórmula que deu o máximo (para mostrar ao passar o mouse). */
  formula?: string;
  /** A fórmula está malformada. */
  erro?: boolean;
}

/** Escopo de variáveis: a raiz, ou uma entrada (que enxerga a raiz). */
export class Scope {
  vars: Record<string, ExprValue> = {};
  lists: Record<string, ExprValue[]> = {};
  nodes: Record<string, NodeCalc> = {};
  constructor(public parent?: Scope) {}

  get(key: string): ExprValue | undefined {
    return key in this.vars ? this.vars[key] : this.parent?.get(key);
  }
  list(path: string): ExprValue[] | undefined {
    return path in this.lists ? this.lists[path] : this.parent?.list(path);
  }
  /** Para as expressões, com variáveis locais por cima ({total}, {mod}, {valor}…). */
  expr(local: Record<string, ExprValue> = {}): ExprScope {
    return { get: (k) => (k in local ? local[k] : this.get(k)), list: (p) => this.list(p) };
  }
  set(key: string, v: ExprValue) {
    this.vars[normKey(key)] = v;
  }
}

export interface SheetCalc {
  automation: boolean;
  root: Scope;
  /** Escopo de cada entrada, pelo id da entrada. */
  entries: Record<string, Scope>;
}

const num = (v: unknown): number => {
  if (typeof v === "number") return Number.isFinite(v) ? v : 0;
  if (typeof v === "boolean") return v ? 1 : 0;
  const n = Number(String(v ?? "").replace(",", "."));
  return Number.isFinite(n) ? n : 0;
};
export const asResource = (v: Value | undefined): ResourceValue => (v && typeof v === "object" && !Array.isArray(v) && "atual" in v ? v : { atual: num(v) });
export const asAttribute = (v: Value | undefined, padrao = 0): AttributeValue => (v && typeof v === "object" && !Array.isArray(v) && "valor" in v ? v : { valor: v === undefined ? padrao : num(v), bonus: 0 });
export const asSkill = (v: Value | undefined): SkillValue => (v && typeof v === "object" && !Array.isArray(v) && "marca" in v ? v : { marca: 0, bonus: 0 });
export const asEntries = (v: Value | undefined): Entry[] => (Array.isArray(v) ? v : []);

/** Variáveis locais da fórmula de uma perícia. */
export const skillLocals = (total: number, mod: number, sk: SkillValue, itemBonus = 0): Record<string, ExprValue> => ({
  total,
  mod,
  marca: sk.marca,
  marcado: sk.marca,
  bonus: num(sk.bonus) + itemBonus,
});

/** Passadas sobre a árvore: fórmulas que dependem de outras (ou de somas de listas) se acertam em poucas voltas. */
const PASSES = 4;

export function computeSheet(t: SheetTemplate, s: SheetValues, automation: boolean): SheetCalc {
  const bonuses = automation ? itemBonuses(s.inventario) : null;
  const calc: SheetCalc = { automation, root: new Scope(), entries: {} };
  const bonusFor = (n: { label: string; key: string }) => {
    if (!bonuses) return { total: 0, fontes: "" };
    const found = [...new Set([normKey(n.label), normKey(n.key)])].map((k) => bonuses.get(k));
    return { total: found.reduce((a, b) => a + b.total, 0), fontes: describeSources(found.flatMap((b) => b.sources)) };
  };

  // Moedas: cada uma pela sigla, e {dinheiro} com o total na moeda base.
  const money = s.dinheiro ?? {};
  let total = 0;
  for (const m of t.moedas) {
    const n = num(money[m.id]);
    calc.root.set(m.sigla || m.nome, n);
    total += n * (m.valor || 0);
  }
  calc.root.set("dinheiro", Math.round(total * 100) / 100);

  const level = (nodes: SheetNode[], values: Record<string, Value>, scope: Scope) => {
    const ev = (f: string, local?: Record<string, ExprValue>) => evaluateNumber(f, scope.expr(local));
    for (const n of scopeNodes(nodes)) {
      const v = values[n.id];
      switch (n.tipo) {
        case "texto":
        case "opcoes":
          scope.set(n.key, typeof v === "string" ? v : v === undefined ? "" : String(v));
          break;
        case "marcador":
          scope.set(n.key, v ? 1 : 0);
          scope.nodes[n.id] = { valor: v ? 1 : 0 };
          break;
        case "numero": {
          const b = bonusFor(n);
          const value = (v === undefined ? (n.padrao ?? 0) : num(v)) + b.total;
          const min = n.min?.trim() ? (ev(n.min) ?? undefined) : undefined;
          const max = n.max?.trim() ? (ev(n.max) ?? undefined) : undefined;
          scope.nodes[n.id] = { valor: value, bonus: b.total, fontes: b.fontes, min, max };
          scope.set(n.key, value);
          if (max !== undefined) scope.set(`${n.key}max`, max);
          break;
        }
        case "formula": {
          const b = bonusFor(n);
          const r = automation && n.formula.trim() ? ev(n.formula) : null;
          const value = (automation ? (r ?? 0) : num(v)) + b.total;
          scope.nodes[n.id] = { valor: value, bonus: b.total, fontes: b.fontes, erro: automation && r === null && !!n.formula.trim(), travado: automation };
          scope.set(n.key, value);
          break;
        }
        case "rolagem": {
          const fixed = ev(stripDice(n.formula)) ?? 0;
          scope.nodes[n.id] = { valor: fixed };
          scope.set(n.key, fixed);
          break;
        }
        case "recurso": {
          const r = asResource(v);
          const travado = automation && !!n.max?.trim();
          const formula = travado ? n.max : automation ? r.maxFormula?.trim() || undefined : undefined;
          const base = formula ? (ev(formula) ?? num(r.max)) : num(r.max ?? n.max);
          const b = bonusFor(n);
          const max = base + b.total;
          scope.nodes[n.id] = { valor: num(r.atual), max, bonus: b.total, fontes: b.fontes, travado, formula };
          scope.set(n.key, num(r.atual));
          scope.set(`${n.key}max`, max);
          break;
        }
        case "trilha": {
          const max = Math.max(0, Math.min(200, Math.round(ev(n.max) ?? 0)));
          const value = Math.max(0, Math.min(max, num(v)));
          scope.nodes[n.id] = { valor: value, max };
          scope.set(n.key, value);
          scope.set(`${n.key}max`, max);
          break;
        }
        case "contador": {
          const min = n.min?.trim() ? (ev(n.min) ?? undefined) : undefined;
          const max = n.max?.trim() ? (ev(n.max) ?? undefined) : undefined;
          scope.nodes[n.id] = { valor: num(v), min, max };
          scope.set(n.key, num(v));
          if (max !== undefined) scope.set(`${n.key}max`, max);
          break;
        }
        case "relogio": {
          const value = Math.max(0, Math.min(n.segmentos, num(v)));
          scope.nodes[n.id] = { valor: value, max: n.segmentos };
          scope.set(n.key, value);
          break;
        }
        case "dadoUso": {
          // O valor é quantas vezes desceu: 0 = primeiro dado; passou do último = acabou (0).
          const step = Math.max(0, Math.round(num(v)));
          const face = n.faces[step] ?? 0;
          scope.nodes[n.id] = { valor: face, max: n.faces.length };
          scope.set(n.key, face);
          break;
        }
        case "atributo": {
          const a = asAttribute(v, n.padrao ?? 0);
          const b = bonusFor(n);
          const total = num(a.valor) + (n.bonus ? num(a.bonus) : 0) + b.total;
          const mod = n.mod?.trim() ? ev(n.mod, { valor: total, total }) : null;
          scope.nodes[n.id] = { valor: total, mod, bonus: b.total, fontes: b.fontes };
          scope.set(n.key, total);
          scope.set(`${n.key}base`, num(a.valor));
          if (mod !== null) scope.set(`${n.key}mod`, mod);
          break;
        }
        case "pericia": {
          const sk = asSkill(v);
          const attr = n.atributo ? normKey(n.atributo) : "";
          const total = attr ? num(scope.get(attr)) : 0;
          const modV = attr ? scope.get(`${attr}mod`) : undefined;
          const mod = modV === undefined ? total : num(modV);
          // Bônus de itens entra junto com o bônus à mão ({bonus}).
          const b = bonusFor(n);
          const fixed = ev(stripDice(n.formula), skillLocals(total, mod, sk, b.total)) ?? 0;
          scope.nodes[n.id] = { valor: fixed, bonus: b.total, fontes: b.fontes };
          scope.set(n.key, fixed);
          scope.set(`${n.key}marca`, sk.marca);
          break;
        }
        case "repetidor": {
          const entries = asEntries(v);
          const fields = scopeNodes(n.filhos).filter((c): c is Extract<SheetNode, { key: string }> => "key" in c);
          const lists: Record<string, ExprValue[]> = {};
          for (const f of fields) lists[`${normKey(n.key)}.${normKey(f.key)}`] = [];
          for (const e of entries) {
            const child = calc.entries[e.id] ?? new Scope(scope);
            child.vars = {};
            calc.entries[e.id] = child;
            level(n.filhos, e.valores ?? {}, child);
            for (const f of fields) lists[`${normKey(n.key)}.${normKey(f.key)}`]!.push(child.vars[normKey(f.key)] ?? 0);
          }
          lists[normKey(n.key)] = entries.map(() => 1);
          Object.assign(scope.lists, lists);
          scope.set(n.key, entries.length);
          break;
        }
        default:
          break;
      }
    }
  };

  for (let pass = 0; pass < PASSES; pass++) level(t.raiz as SheetNode[], s.valores, calc.root);
  return calc;
}

/** Escopo de um lugar da ficha: a raiz, ou a entrada mais de dentro do caminho. */
export const scopeAt = (calc: SheetCalc, entryPath: string[] = []) => (entryPath.length ? (calc.entries[entryPath.at(-1)!] ?? calc.root) : calc.root);
