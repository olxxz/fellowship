// Aventura → campanha: os personagens, itens e lugares viram entradas do compêndio; o roteiro do mestre é lido
// direto da aventura (ordem das cenas, texto para ler em voz alta, testes e para onde cada escolha leva).
import { adventureById } from "./index";
import { SAGA_ASSETS } from "./shared";
import { type Adventure, type AdventureCondition, type AdventureEffect, type AdventureGoto, choiceCondition, choiceTargets, itemInfo } from "@fellowship/core";

export interface AdventureEntry {
  key: string;
  kind: "personagem" | "item" | "local" | "nota";
  name: string;
  summary: string;
  body: string;
  icon: string;
  color: string;
  data: Record<string, unknown>;
}

const cut = (t: string, n: number) => (t.length > n ? `${t.slice(0, n - 1).trimEnd()}…` : t);

/** Entradas do compêndio. Com `arte`, a ilustração em ASCII vai junto (some quando alguém põe uma imagem). */
export function adventureEntries(a: Adventure, { arte }: { arte: boolean }): AdventureEntry[] {
  const art = (s?: string) => (arte && s ? { arte: s } : {});
  const saga = a.saga ? SAGA_ASSETS[a.saga.id] : undefined;
  const shared = saga?.map[a.id] ?? {};
  const out: AdventureEntry[] = [];
  // O que é da saga ganha a chave da saga (não repete ao levar outra história dela) e a descrição das duas épocas.
  const push = (local: string, e: Omit<AdventureEntry, "key">) => {
    const s = shared[local];
    if (s && a.saga && saga?.assets[s]) {
      const g = saga.assets[s];
      out.push({ ...e, key: `saga:${a.saga.id}:${s}`, name: g.nome, summary: cut(g.descricao, 300), body: g.descricao });
    } else out.push({ ...e, key: local });
  };
  for (const [k, n] of Object.entries(a.personagens ?? {}))
    push(`personagem:${k}`, { kind: "personagem", name: n.nome, summary: cut(n.descricao, 300), body: n.descricao, icon: "person", color: a.cor, data: art(n.arte) });
  for (const k of Object.keys(a.itens)) {
    const i = itemInfo(a, k);
    push(`item:${k}`, { kind: "item", name: i.nome, summary: cut(i.descricao ?? "", 300), body: i.descricao ?? "", icon: "box", color: "#d4a24c", data: art(i.arte) });
  }
  for (const [k, l] of Object.entries(a.locais ?? {})) {
    const cenaArte = l.cenas?.map((c) => a.cenas[c]?.arte).find(Boolean);
    push(`local:${k}`, { kind: "local", name: l.nome, summary: cut(l.descricao, 300), body: l.descricao, icon: "map", color: "#5b8a72", data: art(l.arte ?? cenaArte) });
  }
  // Assets de mundo da saga (livro do farol, mestre Valério…), com a arte da cena de onde vêm.
  for (const key of (a.saga && saga?.extras[a.id]) || []) {
    const g = saga!.assets[key];
    if (!g || out.some((e) => e.key === `saga:${a.saga!.id}:${key}`)) continue;
    const src = g.arteDe ? adventureById(g.arteDe.aventura) : undefined;
    const arteSrc =
      !src || !g.arteDe
        ? undefined
        : g.arteDe.tipo === "cena"
          ? src.cenas[g.arteDe.chave]?.arte
          : g.arteDe.tipo === "item"
            ? itemInfo(src, g.arteDe.chave).arte
            : src.personagens?.[g.arteDe.chave]?.arte;
    const look = { personagem: { icon: "person", color: a.cor }, item: { icon: "box", color: "#d4a24c" }, local: { icon: "map", color: "#5b8a72" }, nota: { icon: "book", color: "#9b9ba5" } }[g.kind];
    out.push({ key: `saga:${a.saga!.id}:${key}`, kind: g.kind as AdventureEntry["kind"], name: g.nome, summary: cut(g.descricao, 300), body: g.descricao, ...look, data: art(arteSrc) });
  }
  return out;
}

/** Cenas na ordem em que o grupo provavelmente passa (busca em largura a partir do início; finais no fim). */
export function sceneOrder(a: Adventure): string[] {
  const seen = new Set<string>([a.inicio]);
  const order = [a.inicio];
  for (let i = 0; i < order.length; i++)
    for (const c of a.cenas[order[i]!]?.escolhas ?? [])
      for (const t of choiceTargets(c))
        if (!seen.has(t) && a.cenas[t]) {
          seen.add(t);
          order.push(t);
        }
  for (const id of Object.keys(a.cenas)) if (!seen.has(id)) order.push(id);
  return [...order.filter((id) => !a.cenas[id]!.fim), ...order.filter((id) => a.cenas[id]!.fim)];
}

/** Lugar de cada cena (pelo `cenas` dos lugares). */
export function placeOf(a: Adventure, cena: string) {
  for (const [k, l] of Object.entries(a.locais ?? {})) if (l.cenas?.includes(cena)) return { key: k, ...l };
  return null;
}

const statName = (a: Adventure, key: string) => a.stats.find((s) => s.key === key)?.nome ?? key;

/** A condição em português, para o mestre ("tem Badalo de bronze e não marcou luz"). */
export function describeCondition(a: Adventure, c: AdventureCondition): string {
  if ("item" in c) return `tem ${itemInfo(a, c.item).nome}`;
  if ("flag" in c) return `marcou "${c.flag}"`;
  if ("conhece" in c) return `conhece ${a.personagens?.[c.conhece]?.nome ?? c.conhece}`;
  if ("vida" in c) return [c.vida.min !== undefined && `vida ${c.vida.min} ou mais`, c.vida.max !== undefined && `vida ${c.vida.max} ou menos`].filter(Boolean).join(" e ");
  if ("nao" in c) {
    const inner = c.nao;
    if ("item" in inner) return `não tem ${itemInfo(a, inner.item).nome}`;
    if ("flag" in inner) return `não marcou "${inner.flag}"`;
    return `não (${describeCondition(a, inner)})`;
  }
  const parts = ("todas" in c ? c.todas : c.alguma).map((x) => describeCondition(a, x));
  return parts.join("todas" in c ? " e " : " ou ");
}

export type GotoView = { cena: string } | { se: string; entao: GotoView; senao: GotoView };
export function gotoView(a: Adventure, g: AdventureGoto): GotoView {
  return typeof g === "string" ? { cena: g } : { se: describeCondition(a, g.se), entao: gotoView(a, g.entao), senao: gotoView(a, g.senao) };
}

export function describeEffect(a: Adventure, e: AdventureEffect): string | null {
  if ("item" in e) return `ganha ${itemInfo(a, e.item).nome}`;
  if ("tirarItem" in e) return `perde ${itemInfo(a, e.tirarItem).nome}`;
  if ("conhece" in e) return `conhece ${a.personagens?.[e.conhece]?.nome ?? e.conhece}`;
  if ("vida" in e) return e.vida >= 0 ? `recupera ${e.vida} de vida` : `perde ${-e.vida} de vida`;
  if ("dano" in e) return `sofre ${e.dano} de dano`;
  if ("flag" in e) return `marca "${e.flag}"`;
  return null;
}

export { choiceCondition, statName };
