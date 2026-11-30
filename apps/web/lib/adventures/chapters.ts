"use client";

import { type Adventure, type AdventureCarry, adventureUsage, itemInfo } from "@fellowship/core";
import { adventureById, adventures } from "./index";
import { loadSave } from "./progress";

// Capítulos: aventuras da mesma saga com `continua`. O que você fez num capítulo (itens e marcas) segue para o
// próximo, e escolhas de um capítulo podem abrir ou trancar caminhos (e finais) dos seguintes.

/** Capítulos da mesma história, em ordem. */
export function chaptersOf(a: Adventure): Adventure[] {
  if (!a.saga) return [a];
  return adventures.filter((x) => x.saga?.id === a.saga!.id).sort((x, y) => x.saga!.ordem - y.saga!.ordem);
}

export function previousChapter(a: Adventure): Adventure | undefined {
  if (!a.saga?.continua) return undefined;
  const list = chaptersOf(a);
  const i = list.findIndex((x) => x.id === a.id);
  return i > 0 ? list[i - 1] : undefined;
}

/** O que segue do capítulo anterior, se ele foi terminado (qualquer final, menos a derrota). */
export function carryFor(a: Adventure): { carry: AdventureCarry; from?: Adventure; finished: boolean } {
  const prev = previousChapter(a);
  if (!prev) return { carry: {}, finished: false };
  const save = loadSave(prev.id);
  const fim = save ? prev.cenas[save.state.cena]?.fim : undefined;
  if (!save || !fim || fim === "derrota") return { carry: {}, from: prev, finished: false };
  return { carry: { itens: save.state.itens, flags: save.state.flags }, from: prev, finished: true };
}

/** Nomes dos itens que vêm do capítulo anterior (como o capítulo anterior os chama). */
export function carriedItemNames(from: Adventure, carry: AdventureCarry) {
  return (carry.itens ?? []).map((i) => itemInfo(from, i).nome);
}

/** Itens e marcas que capítulos anteriores podem dar (para validar perguntas que vêm de lá). */
export function externalsFor(a: Adventure): AdventureCarry {
  const out = { itens: new Set<string>(), flags: new Set<string>() };
  if (!a.saga?.continua) return { itens: [], flags: [] };
  for (const c of chaptersOf(a)) {
    if (c.id === a.id) break;
    const u = adventureUsage(c);
    u.da.item.forEach((_, k) => out.itens.add(k));
    u.da.flag.forEach((_, k) => out.flags.add(k));
  }
  return { itens: [...out.itens], flags: [...out.flags] };
}

export interface ChapterLink {
  kind: "item" | "flag";
  key: string;
  /** Capítulo e cenas onde é dado. */
  from: { id: string; titulo: string; cenas: string[] };
  /** Capítulo e cenas onde é perguntado. */
  to: { id: string; titulo: string; cenas: string[] };
}

/** Ligações entre capítulos: o que um capítulo dá e outro, mais adiante, pergunta. */
export function chapterLinks(a: Adventure): ChapterLink[] {
  const list = chaptersOf(a).filter((c) => c.saga?.continua || c.id === chaptersOf(a)[0]?.id);
  const usage = list.map((c) => ({ c, u: adventureUsage(c) }));
  const links: ChapterLink[] = [];
  usage.forEach(({ c: giver, u: g }, i) => {
    usage.slice(i + 1).forEach(({ c: asker, u: q }) => {
      for (const kind of ["item", "flag"] as const)
        g.da[kind].forEach((cenas, key) => {
          const asked = q.usa[kind].get(key);
          if (asked) links.push({ kind, key, from: { id: giver.id, titulo: giver.titulo, cenas }, to: { id: asker.id, titulo: asker.titulo, cenas: asked } });
        });
    });
  });
  return links.filter((l) => l.from.id === a.id || l.to.id === a.id);
}

export { adventureById };
