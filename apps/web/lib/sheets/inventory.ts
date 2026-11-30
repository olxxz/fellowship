import type { Effect } from "@/components/compendium/effects";

/**
 * Item no inventário da ficha. Guarda uma cópia do que veio do compêndio (nome, dano, efeitos), para a ficha
 * funcionar mesmo se a entrada mudar ou estiver escondida; dá para atualizar do compêndio depois.
 */
export interface InventoryItem {
  id: string;
  entryId?: string | null;
  numero?: number | null;
  nome: string;
  kind: string;
  equipado: boolean;
  qtd: number;
  dano?: string;
  tipoDano?: string;
  efeitos: Effect[];
  /** Onde encaixa no corpo (do compêndio): "Orelhas", "Mão principal", "Duas mãos"… */
  encaixe?: string;
  /** Quanto do encaixe ocupa (par de brincos = 2). */
  ocupa?: number;
  /** Encaixe em que está equipado (id do modelo). */
  slot?: string;
  /** Equipado passando do limite, com a permissão do mestre. */
  excecao?: boolean;
}

const norm = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .trim();

export interface BonusSource {
  nome: string;
  valor: number;
}

/** Bônus dos itens por atributo (nome normalizado): equipados, ou "sempre" (só por ter). */
export function itemBonuses(items: InventoryItem[] | undefined) {
  const map = new Map<string, { total: number; sources: BonusSource[] }>();
  for (const it of items ?? []) {
    for (const e of it.efeitos ?? []) {
      if (e.tipo !== "bonus" || !e.alvo) continue;
      if (e.quando === "equipado" && !it.equipado) continue;
      const key = norm(e.alvo);
      const cur = map.get(key) ?? { total: 0, sources: [] };
      cur.total += e.valor;
      cur.sources.push({ nome: it.nome, valor: e.valor });
      map.set(key, cur);
    }
  }
  return {
    get: (alvo: string) => map.get(norm(alvo)) ?? { total: 0, sources: [] as BonusSource[] },
  };
}

export const describeSources = (sources: BonusSource[]) => sources.map((s) => `${s.valor >= 0 ? "+" : ""}${s.valor} de ${s.nome}`).join(", ");

/**
 * Ataque com a arma: rola o dano (com os danos extras dos itens equipados) e depois cada gatilho "ao acertar"
 * (a chance em d100; se passar, a rolagem e a duração). Tudo vai para a mesa, com os dados 3D.
 */
export async function rollAttack(item: InventoryItem, all: InventoryItem[], roll: (formula: string, label: string) => Promise<number | null> | void) {
  // Arma com faixas no d20: rola o ataque primeiro; a faixa em que cair soma dano ou vira crítico.
  const bands = item.efeitos.filter((e): e is Extract<Effect, { tipo: "faixa" }> => e.tipo === "faixa");
  let bandExtra: string[] = [];
  let crit = false;
  if (bands.length) {
    const d20 = await roll("1d20", `Ataque: ${item.nome}`);
    if (typeof d20 === "number") {
      const hit = bands.filter((b) => d20 >= Math.min(b.de, b.ate) && d20 <= Math.max(b.de, b.ate));
      crit = hit.some((b) => b.resultado === "critico");
      bandExtra = hit.filter((b) => b.resultado === "dano" && b.formula).map((b) => b.formula!);
    }
  }
  const extras = all
    .filter((x) => x.equipado || x.id === item.id)
    .flatMap((x) => x.efeitos.filter((e): e is Extract<Effect, { tipo: "dano" }> => e.tipo === "dano").map((e) => ({ e, from: x })));
  const base = [item.dano || "1d4", ...extras.map((x) => x.e.formula), ...bandExtra].join(" + ");
  const formula = crit ? doubleDice(base) : base;
  await roll(formula, `${crit ? "Crítico! " : ""}Dano: ${item.nome}${extras.length ? ` (${extras.map((x) => x.e.tipoDano ?? x.from.nome).join(", ")})` : ""}${bandExtra.length ? ` +${bandExtra.join(" +")} pela faixa` : ""}`);
  const triggers = all
    .filter((x) => x.equipado || x.id === item.id)
    .flatMap((x) => x.efeitos.filter((e): e is Extract<Effect, { tipo: "gatilho" }> => e.tipo === "gatilho" && e.quando === "acerto").map((e) => ({ e, from: x })));
  for (const { e, from } of triggers) {
    const chance = e.chance ?? 100;
    if (chance < 100) {
      const d = await roll("1d100", `${e.nome || from.nome}: chance de ${chance}% (passa com ${chance} ou menos)`);
      if (typeof d === "number" && d > chance) continue;
    }
    if (e.formula) await roll(e.formula.replace(/[^0-9dkhl+\-*/() ]/gi, "").trim() || "1d4", `${e.nome || from.nome}${e.formula ? ` (${e.formula})` : ""}`);
    if (e.duracao && /\d+d\d+/i.test(e.duracao)) await roll(e.duracao.match(/\d+d\d+([+-]\d+)?/i)![0], `${e.nome || from.nome}: duração (${e.duracao})`);
  }
}

/** Crítico: dobra a quantidade de dados ("3d4 + 2" vira "6d4 + 2"). */
export function doubleDice(formula: string) {
  return formula.replace(/(\d*)d(\d+)/gi, (_, n: string, sides: string) => `${(Number(n) || 1) * 2}d${sides}`);
}
