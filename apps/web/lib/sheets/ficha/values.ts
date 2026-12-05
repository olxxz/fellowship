// Mexer nos valores da ficha: ler e escrever num lugar (raiz ou dentro de entradas de listas), regras de
// transbordo (XP sobe o nível), dar valores (o mestre dá XP) e montar as rolagens.
import type { ResolvedBand } from "@fellowship/core";
import { evaluateNumber, fillVars, normKey, type ExprValue } from "../expr";
import { asAttribute, asEntries, asResource, asSkill, computeSheet, scopeAt, skillLocals, type SheetCalc } from "./compute";
import { newId, nodeByKey, scopeNodes } from "./tree";
import type { Entry, RollBand, SheetNode, SheetTemplate, SheetValues, Value } from "./model";

/** Caminho até uma entrada: a lista (id do repetidor) e a entrada, de fora para dentro. */
export type EntryPath = Array<{ rep: string; entry: string }>;

export function emptySheet(): SheetValues {
  return { v: 3, valores: {} };
}

/** Os valores de um lugar (raiz ou entrada). */
export function valuesAt(s: SheetValues, path: EntryPath = []): Record<string, Value> {
  let level = s.valores;
  for (const step of path) {
    const e = asEntries(level[step.rep]).find((x) => x.id === step.entry);
    if (!e) return {};
    level = e.valores ?? {};
  }
  return level;
}

/** Troca os valores de um lugar pelo que `fn` devolver. */
export function updateAt(s: SheetValues, path: EntryPath, fn: (values: Record<string, Value>) => Record<string, Value>): SheetValues {
  const go = (level: Record<string, Value>, rest: EntryPath): Record<string, Value> => {
    if (rest.length === 0) return fn(level);
    const [step, ...more] = rest as [EntryPath[number], ...EntryPath];
    const entries = asEntries(level[step.rep]).map((e) => (e.id === step.entry ? { ...e, valores: go(e.valores ?? {}, more) } : e));
    return { ...level, [step.rep]: entries };
  };
  return { ...s, valores: go(s.valores, path) };
}

export const setValue = (s: SheetValues, path: EntryPath, nodeId: string, value: Value) => updateAt(s, path, (v) => ({ ...v, [nodeId]: value }));

export function addEntry(s: SheetValues, path: EntryPath, repId: string, valores: Record<string, Value> = {}): { sheet: SheetValues; id: string } {
  const id = newId();
  return { sheet: updateAt(s, path, (v) => ({ ...v, [repId]: [...asEntries(v[repId]), { id, valores }] })), id };
}

export function removeEntry(s: SheetValues, path: EntryPath, repId: string, entryId: string) {
  return updateAt(s, path, (v) => ({ ...v, [repId]: asEntries(v[repId]).filter((e) => e.id !== entryId) }));
}

export function moveEntry(s: SheetValues, path: EntryPath, repId: string, entryId: string, delta: number) {
  return updateAt(s, path, (v) => {
    const list = [...asEntries(v[repId])];
    const i = list.findIndex((e) => e.id === entryId);
    const j = i + delta;
    if (i < 0 || j < 0 || j >= list.length) return v;
    [list[i], list[j]] = [list[j]!, list[i]!];
    return { ...v, [repId]: list };
  });
}

/** Entrada com ids novos (duplicar). */
export function cloneEntry(e: Entry): Entry {
  const valores = Object.fromEntries(Object.entries(e.valores ?? {}).map(([k, v]) => [k, Array.isArray(v) ? v.map(cloneEntry) : v]));
  return { id: newId(), valores };
}

const num = (v: unknown) => (typeof v === "number" ? v : Number(v) || 0);

// ─────────────────────────────── Valor "contável" de um nó ───────────────────────────────

type Countable = Extract<SheetNode, { tipo: "numero" | "recurso" | "contador" | "trilha" | "atributo" | "relogio" }>;
const COUNTABLE = new Set(["numero", "recurso", "contador", "trilha", "atributo", "relogio"]);
export const isCountable = (n: SheetNode): n is Countable => COUNTABLE.has(n.tipo);

/** O número guardado (sem bônus de itens): atual do recurso, valor do atributo, número. */
export function rawNumber(n: Countable, v: Value | undefined): number {
  if (n.tipo === "recurso") return num(asResource(v).atual);
  if (n.tipo === "atributo") return num(asAttribute(v, n.padrao ?? 0).valor);
  if (n.tipo === "numero" && v === undefined) return n.padrao ?? 0;
  return num(v);
}

export function withRawNumber(n: Countable, v: Value | undefined, value: number): Value {
  if (n.tipo === "recurso") return { ...asResource(v), atual: value };
  if (n.tipo === "atributo") return { ...asAttribute(v, n.padrao ?? 0), valor: value };
  return value;
}

// ─────────────────────────────── Transbordo ───────────────────────────────

const MAX_STEPS = 200;

/**
 * Aplica as regras de transbordo da raiz até nada mais mudar: XP ≥ máximo vira +1 de Nível (com a sobra), o máximo
 * é recalculado com o nível novo, e se ainda passar sobe de novo. Com `desce`, XP abaixo de zero desce o nível.
 * Sem automação, as regras não rodam (cada um faz à mão).
 */
export function applyOverflow(t: SheetTemplate, s: SheetValues, automation: boolean): SheetValues {
  if (!automation) return s;
  const ruled = scopeNodes(t.raiz as SheetNode[]).filter(
    (n): n is Extract<SheetNode, { tipo: "numero" | "recurso" | "contador" }> => (n.tipo === "numero" || n.tipo === "recurso" || n.tipo === "contador") && !!n.regra?.alvo && n.regra.passo !== 0,
  );
  if (ruled.length === 0) return s;
  let cur = s;
  for (let step = 0; step < MAX_STEPS; step++) {
    const calc = computeSheet(t, cur, true);
    let changed = false;
    for (const n of ruled) {
      const rule = n.regra!;
      const target = nodeByKey(t.raiz as SheetNode[], rule.alvo);
      const max = calc.root.nodes[n.id]?.max;
      if (!target || target.id === n.id || !isCountable(target) || max === undefined || max <= 0) continue;
      const value = rawNumber(n, cur.valores[n.id]);
      const tv = rawNumber(target, cur.valores[target.id]);
      if (value >= max) {
        cur = setValue(cur, [], target.id, withRawNumber(target, cur.valores[target.id], tv + rule.passo));
        cur = setValue(cur, [], n.id, withRawNumber(n, cur.valores[n.id], rule.sobra === false ? 0 : value - max));
        changed = true;
        break;
      }
      if (rule.desce && value < 0) {
        const floor = target.tipo === "numero" || target.tipo === "contador" ? (target.min?.trim() ? (evaluateNumber(target.min, calc.root.expr()) ?? 0) : 0) : 0;
        if (tv - rule.passo < floor) {
          cur = setValue(cur, [], n.id, withRawNumber(n, cur.valores[n.id], 0));
        } else {
          cur = setValue(cur, [], target.id, withRawNumber(target, cur.valores[target.id], tv - rule.passo));
          const newMax = computeSheet(t, cur, true).root.nodes[n.id]?.max ?? 0;
          cur = setValue(cur, [], n.id, withRawNumber(n, cur.valores[n.id], value + newMax));
        }
        changed = true;
        break;
      }
    }
    if (!changed) return cur;
  }
  return cur;
}

/** Variáveis que o mestre pode dar (números da raiz): XP, ouro escrito como número, pontos. */
export function grantableNodes(t: SheetTemplate): Countable[] {
  return scopeNodes(t.raiz as SheetNode[]).filter(isCountable);
}

/**
 * Soma `delta` na variável `key` (o mestre dá 350 de XP) e aplica as regras. Devolve null se a ficha não tem a
 * variável.
 */
export function grant(t: SheetTemplate, s: SheetValues, key: string, delta: number, automation: boolean): SheetValues | null {
  return changeValue(t, s, key, { mode: "add", amount: delta }, automation);
}

export type ValueChange = { mode: "add" | "set"; amount: number };

/**
 * Soma (`add`) ou troca (`set`) o número da variável `key` e aplica as regras do modelo. Sem regra de transbordo,
 * recurso, trilha e contador não passam do máximo (curar não enche além da vida máxima) e trilha e contador não
 * descem do mínimo; recurso pode ficar negativo (vida abaixo de zero existe em vários sistemas).
 * Devolve null se a ficha não tem a variável.
 */
export function changeValue(t: SheetTemplate, s: SheetValues, key: string, change: ValueChange, automation: boolean): SheetValues | null {
  const n = nodeByKey(t.raiz as SheetNode[], key);
  if (!n || !isCountable(n)) return null;
  const before = rawNumber(n, s.valores[n.id]);
  let value = change.mode === "add" ? before + change.amount : change.amount;
  const ruled = "regra" in n && !!n.regra?.alvo;
  if (!ruled && (n.tipo === "recurso" || n.tipo === "trilha" || n.tipo === "contador")) {
    // O máximo já conta os bônus dos itens (o atual do recurso enche até ele).
    const c = computeSheet(t, s, automation).root.nodes[n.id];
    if (c?.max !== undefined) value = Math.min(value, c.max);
    const min = n.tipo === "trilha" ? 0 : n.tipo === "contador" ? c?.min : undefined;
    if (min !== undefined) value = Math.max(value, min);
  }
  const next = setValue(s, [], n.id, withRawNumber(n, s.valores[n.id], value));
  return applyOverflow(t, next, automation);
}

/** A variável de uma ficha pelo que alguém digitou: a chave ou o nome (sem acento, espaço nem maiúscula), ou o começo dele. */
export function findCountable(t: SheetTemplate, typed: string): Countable | null {
  const want = normKey(typed);
  if (!want) return null;
  const all = grantableNodes(t);
  return (
    all.find((n) => normKey(n.key) === want) ??
    all.find((n) => normKey(n.label) === want) ??
    (all.filter((n) => normKey(n.key).startsWith(want) || normKey(n.label).startsWith(want)).length === 1
      ? all.find((n) => normKey(n.key).startsWith(want) || normKey(n.label).startsWith(want))!
      : null)
  );
}

// ─────────────────────────────── Rolagens ───────────────────────────────

export interface RollRequest {
  formula: string;
  label: string;
  faixas?: RollBand[];
  /** Escopo, para calcular as faixas depois do resultado. */
  local?: Record<string, ExprValue>;
}

/** A rolagem de um nó (atributo, perícia, rolagem; também campos de rolagem dentro de entradas). */
export function rollFor(n: SheetNode, calc: SheetCalc, s: SheetValues, path: EntryPath = []): RollRequest | null {
  const scope = scopeAt(calc, path.map((p) => p.entry));
  const v = valuesAt(s, path)[n.id];
  if (n.tipo === "rolagem") {
    // Sem fórmula no modelo, cada ficha escreve a sua (o valor guardado).
    const f = n.formula.trim() || (typeof v === "string" ? v.trim() : "");
    if (!f) return null;
    return { formula: fillVars(f, scope.expr()), label: n.label, faixas: n.faixas };
  }
  if (n.tipo === "atributo") {
    const c = scope.nodes[n.id];
    const total = c?.valor ?? 0;
    const local = { total, valor: total, mod: c?.mod ?? total };
    const f = n.teste?.trim() || "1d20 + {total}";
    return { formula: fillVars(f, scope.expr(local)), label: n.label, faixas: n.faixas, local };
  }
  if (n.tipo === "pericia") {
    const attr = n.atributo ? normKey(n.atributo) : "";
    const total = attr ? num(scope.get(attr)) : 0;
    const modV = attr ? scope.get(`${attr}mod`) : undefined;
    const local = skillLocals(total, modV === undefined ? total : num(modV), asSkill(v), scope.nodes[n.id]?.bonus ?? 0);
    return { formula: fillVars(n.formula, scope.expr(local)), label: n.label, faixas: n.faixas, local };
  }
  return null;
}

/**
 * As faixas com os limites em números, calculados no lugar da rolagem (antes de rolar). Vão para o servidor, que
 * escolhe a faixa a partir do total sorteado e grava na mensagem.
 */
export function resolveBands(bands: RollBand[] | undefined, calc: SheetCalc, req?: RollRequest, path: EntryPath = []): ResolvedBand[] {
  if (!bands?.length) return [];
  const scope = scopeAt(calc, path.map((p) => p.entry)).expr({ ...(req?.local ?? {}) });
  const lim = (f: string | undefined) => (f?.trim() ? evaluateNumber(f, scope) : null);
  return bands.map((b) => ({ de: lim(b.de), ate: lim(b.ate), nome: b.nome, ...(b.cor ? { cor: b.cor } : {}) }));
}

/** A faixa em que o resultado caiu (ou nenhuma). */
export function bandFor(total: number, bands: RollBand[] | undefined, calc: SheetCalc, req?: RollRequest, path: EntryPath = []): RollBand | null {
  if (!bands?.length) return null;
  const scope = scopeAt(calc, path.map((p) => p.entry)).expr({ ...(req?.local ?? {}), resultado: total });
  for (const b of bands) {
    const de = b.de?.trim() ? evaluateNumber(b.de, scope) : null;
    const ate = b.ate?.trim() ? evaluateNumber(b.ate, scope) : null;
    if ((de === null || total >= de) && (ate === null || total <= ate)) return b;
  }
  return null;
}
