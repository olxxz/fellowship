// Comandos do campo de escrever da Mesa. Os de fala (/o, /i, /s) são tratados no próprio campo; aqui ficam os que
// agem no jogo. Tudo puro (sem rede), para testar.

export type MesaCommand =
  /** /r 1d20+5 Percepção: rola como o personagem em cena (o do cartão). */
  | { kind: "roll"; formula: string; label?: string }
  /** /add vida -5 &Lira,&Bjørn: soma (ou troca, com =) um valor da ficha; sem alvo, no personagem em cena. */
  | { kind: "add"; resource: string; mode: "add" | "set"; amount: number; targets: string[] | null }
  | { kind: "help" }
  | { kind: "error"; message: string };

export const COMMAND_HELP: Array<[string, string]> = [
  ["/r 1d20+5 Percepção", "rola como o personagem em cena"],
  ["/add vida -5", "muda a ficha do personagem em cena"],
  ["/add vida +3 &Lira,&Bjørn", "em outros personagens; &grupo: os dos jogadores; &Nome do grupo ou facção do compêndio"],
  ["/add vida =10", "troca o valor"],
  ["/o texto · /i texto", "fala fora ou dentro do jogo"],
  ["/s nome texto", "sussurro"],
];

const ROLL = /^\/(?:r|rolar|roll)(?:\s+(.*))?$/i;
const ADD = /^\/(?:add|dar|mudar)(?:\s+(.*))?$/i;
const FORMULA = /^(\S+(?:\s*[-+*/x]\s*\S+)*)\s*(.*)$/;

/** Lê um comando. null: não é comando daqui (texto normal, /o, /i, /s seguem como fala). */
export function parseCommand(input: string): MesaCommand | null {
  const text = input.trim();
  if (!text.startsWith("/")) return null;
  if (/^\/(?:\?|ajuda|help|comandos)$/i.test(text) || text === "/") return { kind: "help" };

  const roll = text.match(ROLL);
  if (roll) {
    const rest = (roll[1] ?? "").trim();
    if (!rest) return { kind: "error", message: "Escreva a rolagem: /r 1d20+5" };
    const m = rest.match(FORMULA)!;
    return { kind: "roll", formula: m[1]!, ...(m[2]!.trim() ? { label: m[2]!.trim().slice(0, 80) } : {}) };
  }

  const add = text.match(ADD);
  if (add) {
    const rest = (add[1] ?? "").trim();
    const usage = "Use: /add vida -5 (ou +3, =10) e, se quiser, &Nome,&Outro ou &grupo";
    // Os alvos começam no primeiro &: tudo dali em diante.
    const amp = rest.indexOf("&");
    const head = (amp >= 0 ? rest.slice(0, amp) : rest).trim().split(/\s+/).filter(Boolean);
    if (head.length < 2) return { kind: "error", message: usage };
    const amountText = head.pop()!;
    const resource = head.join(" ");
    const am = amountText.replace(",", ".").match(/^(=)?([+-]?\d+(?:\.\d+)?)$/);
    if (!am) return { kind: "error", message: usage };
    const amount = Number(am[2]);
    if (!Number.isFinite(amount) || Math.abs(amount) > 1e9) return { kind: "error", message: "Número grande demais." };
    if (!am[1] && amount === 0) return { kind: "error", message: "Somar zero não muda nada." };
    const targets =
      amp >= 0
        ? rest
            .slice(amp)
            // Vírgula, ponto e vírgula ou outro &: "&Lira,&Bjørn" e "&Lira &Bjørn" valem igual (nomes podem ter espaço).
            .split(/[,;&]/)
            .map((s) => s.trim())
            .filter(Boolean)
        : null;
    if (targets && !targets.length) return { kind: "error", message: usage };
    return { kind: "add", resource, mode: am[1] ? "set" : "add", amount, targets };
  }

  return null;
}

const fold = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();

export interface TargetCharacter {
  id: string;
  name: string;
  kind: "pc" | "npc";
  /** O nº do personagem no Cenário (&12, o que a sugestão do chat põe). */
  number?: number | null;
}

/** Um grupo ou facção do compêndio e os personagens dele (já com os de grupos dentro dele). */
export interface TargetGroup {
  name: string;
  ids: string[];
}

/**
 * Junta os membros: um grupo dentro de outro (os Lanternas dentro da Guilda) conta os personagens dele também.
 * `rows`: cada linha de membro (a entrada dona, e um personagem ou outra entrada).
 */
export function expandGroups(entries: Array<{ id: string; name: string }>, rows: Array<{ entry_id: string; character_id: string | null; member_entry_id: string | null }>): TargetGroup[] {
  const direct = new Map<string, { chars: Set<string>; subs: Set<string> }>();
  for (const e of entries) direct.set(e.id, { chars: new Set(), subs: new Set() });
  for (const r of rows) {
    const d = direct.get(r.entry_id);
    if (!d) continue;
    if (r.character_id) d.chars.add(r.character_id);
    if (r.member_entry_id) d.subs.add(r.member_entry_id);
  }
  const collect = (id: string, seen: Set<string>): Set<string> => {
    const out = new Set<string>();
    if (seen.has(id)) return out; // ciclo (A dentro de B dentro de A): para
    seen.add(id);
    const d = direct.get(id);
    if (!d) return out;
    d.chars.forEach((c) => out.add(c));
    d.subs.forEach((s) => collect(s, seen).forEach((c) => out.add(c)));
    return out;
  };
  return entries.map((e) => ({ name: e.name, ids: [...collect(e.id, new Set())] }));
}

/**
 * Os personagens pelos nomes digitados (ou pelo nº, &12), ou um grupo/facção do compêndio pelo nome: igual ao nome (sem acento nem maiúscula) ou, se só um começar assim, pelo
 * começo. "grupo" (ou "todos") são os personagens dos jogadores. Devolve os achados e os nomes que não deram.
 */
export function resolveTargets(names: string[], characters: TargetCharacter[], groups: TargetGroup[] = []): { ids: string[]; unknown: string[]; ambiguous: string[] } {
  const ids = new Set<string>();
  const unknown: string[] = [];
  const ambiguous: string[] = [];
  for (const raw of names) {
    const want = fold(raw);
    if (/^\d+$/.test(want)) {
      const hit = characters.find((c) => c.number === Number(want));
      if (hit) ids.add(hit.id);
      else unknown.push(raw);
      continue;
    }
    if (want === "grupo" || want === "todos") {
      for (const c of characters) if (c.kind === "pc") ids.add(c.id);
      continue;
    }
    // Nome igual (personagem antes de grupo); senão, o começo, se só um (personagem ou grupo) começar assim.
    const exact = characters.filter((c) => fold(c.name) === want);
    const exactGroup = exact.length ? [] : groups.filter((g) => fold(g.name) === want);
    const prefix = exact.length || exactGroup.length ? [] : [...characters.filter((c) => fold(c.name).startsWith(want)), ...groups.filter((g) => fold(g.name).startsWith(want))];
    const hits: Array<TargetCharacter | TargetGroup> = exact.length ? exact : exactGroup.length ? exactGroup : prefix;
    if (hits.length === 1) {
      const hit = hits[0]!;
      if ("ids" in hit) {
        // Do grupo, só os personagens desta campanha.
        const here = hit.ids.filter((id) => characters.some((c) => c.id === id));
        if (here.length) here.forEach((id) => ids.add(id));
        else unknown.push(raw);
      } else ids.add(hit.id);
    } else if (hits.length === 0) unknown.push(raw);
    else ambiguous.push(raw);
  }
  return { ids: [...ids], unknown, ambiguous };
}
