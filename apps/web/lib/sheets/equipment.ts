// Encaixes do corpo: onde cada item equipado fica (mão principal, orelhas, cinto…) e quantos cabem.
// O mestre define os encaixes no modelo de ficha; o item diz onde encaixa (no compêndio) e quanto ocupa
// (um par de brincos ocupa as duas orelhas; um brinco só, uma). Passar do limite pede para trocar; o mestre
// pode abrir uma exceção (fica marcada no item).
import { normKey } from "./formula";
import type { InventoryItem } from "./inventory";

export interface BodySlot {
  id: string;
  nome: string;
  capacidade: number;
}

/** Ocupa a mão principal e a secundária. */
export const TWO_HANDS = "duasmaos";

export const DEFAULT_SLOTS: BodySlot[] = [
  { id: "cabeca", nome: "Cabeça", capacidade: 1 },
  { id: "orelhas", nome: "Orelhas", capacidade: 2 },
  { id: "pescoco", nome: "Pescoço", capacidade: 1 },
  { id: "armadura", nome: "Armadura", capacidade: 1 },
  { id: "bracos", nome: "Braços", capacidade: 1 },
  { id: "dedos", nome: "Dedos", capacidade: 4 },
  { id: "cinto", nome: "Cinto", capacidade: 1 },
  { id: "pes", nome: "Pés", capacidade: 1 },
  { id: "principal", nome: "Mão principal", capacidade: 1 },
  { id: "secundaria", nome: "Mão secundária", capacidade: 1 },
];

// Nomes que as pessoas escrevem → encaixe padrão.
const ALIASES: Record<string, string> = {
  mainhand: "principal",
  maoprincipal: "principal",
  arma: "principal",
  offhand: "secundaria",
  maosecundaria: "secundaria",
  escudo: "secundaria",
  orelha: "orelhas",
  brinco: "orelhas",
  brincos: "orelhas",
  colar: "pescoco",
  anel: "dedos",
  aneis: "dedos",
  dedo: "dedos",
  bota: "pes",
  botas: "pes",
  pe: "pes",
  capacete: "cabeca",
  elmo: "cabeca",
  braco: "bracos",
  luva: "bracos",
  luvas: "bracos",
  duasmaos: TWO_HANDS,
  "2maos": TWO_HANDS,
};

/** Encaixe (id) a partir do que está escrito no item (id, nome do encaixe ou apelido). */
export function resolveSlot(text: string | undefined | null, slots: BodySlot[]): string | null {
  if (!text) return null;
  const k = normKey(text);
  if (!k) return null;
  if (k === TWO_HANDS || ALIASES[k] === TWO_HANDS) return TWO_HANDS;
  const direct = slots.find((s) => s.id === k || normKey(s.nome) === k);
  if (direct) return direct.id;
  const alias = ALIASES[k];
  return alias && slots.some((s) => s.id === alias) ? alias : null;
}

/** Encaixe sugerido para o item: o que veio do compêndio ou, sem isso, pelo tipo (arma na mão, armadura no corpo). */
export function suggestedSlot(item: InventoryItem, slots: BodySlot[]): string | null {
  return resolveSlot(item.encaixe, slots) ?? (item.kind === "arma" ? resolveSlot("principal", slots) : item.kind === "armadura" ? resolveSlot("armadura", slots) : null);
}

/** Encaixes que o item ocupa de fato (duas mãos = principal + secundária). */
export function slotsOf(slotId: string | null | undefined): string[] {
  if (!slotId) return [];
  return slotId === TWO_HANDS ? ["principal", "secundaria"] : [slotId];
}

const used = (item: InventoryItem) => Math.max(1, item.ocupa ?? 1);

/** Quanto do encaixe está ocupado (sem contar `except`). */
export function slotUsage(items: InventoryItem[], slotId: string, except?: string) {
  return items.filter((x) => x.equipado && x.id !== except && slotsOf(x.slot).includes(slotId)).reduce((n, x) => n + used(x), 0);
}

export type EquipPlan = { ok: true } | { ok: false; slotNames: string[]; conflicts: InventoryItem[] };

/** Cabe equipar o item neste encaixe? Se não, quem teria de sair. */
export function planEquip(items: InventoryItem[], item: InventoryItem, slotId: string | null, slots: BodySlot[]): EquipPlan {
  if (!slotId) return { ok: true };
  const need = used(item);
  const names: string[] = [];
  const conflicts = new Map<string, InventoryItem>();
  for (const sid of slotsOf(slotId)) {
    const slot = slots.find((s) => s.id === sid);
    if (!slot) continue;
    if (slotUsage(items, sid, item.id) + need <= slot.capacidade) continue;
    names.push(slot.nome);
    // Sai quem está ali, do mais antigo para o mais novo, até caber.
    let free = slot.capacidade - slotUsage(items, sid, item.id);
    for (const x of items.filter((y) => y.equipado && y.id !== item.id && slotsOf(y.slot).includes(sid))) {
      if (free >= need) break;
      conflicts.set(x.id, x);
      free += used(x);
    }
  }
  return names.length ? { ok: false, slotNames: names, conflicts: [...conflicts.values()] } : { ok: true };
}

/** Equipa (tirando quem precisa sair, se `swap`) ou desequipa. */
export function applyEquip(items: InventoryItem[], id: string, slotId: string | null, opts: { swap?: InventoryItem[]; exception?: boolean } = {}): InventoryItem[] {
  const out = new Set((opts.swap ?? []).map((x) => x.id));
  return items.map((x) => {
    if (x.id === id) return { ...x, equipado: true, slot: slotId ?? undefined, excecao: opts.exception || undefined };
    if (out.has(x.id)) return { ...x, equipado: false, slot: undefined, excecao: undefined };
    return x;
  });
}

export function unequip(items: InventoryItem[], id: string): InventoryItem[] {
  return items.map((x) => (x.id === id ? { ...x, equipado: false, slot: undefined, excecao: undefined } : x));
}

/** Limpa a lista de encaixes do modelo (nomes vazios, ids repetidos). */
export function normalizeSlots(raw: unknown): BodySlot[] {
  if (!Array.isArray(raw)) return DEFAULT_SLOTS.map((s) => ({ ...s }));
  const seen = new Set<string>();
  const out: BodySlot[] = [];
  for (const r of raw as Array<Partial<BodySlot>>) {
    if (!r || typeof r.nome !== "string" || !r.nome.trim()) continue;
    let id = typeof r.id === "string" && r.id ? r.id : normKey(r.nome) || "encaixe";
    while (seen.has(id)) id += "x";
    seen.add(id);
    out.push({ id, nome: r.nome.trim().slice(0, 30), capacidade: Math.max(1, Math.min(20, Math.round(Number(r.capacidade) || 1))) });
  }
  return out;
}
