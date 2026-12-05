// Modelo de ficha da campanha: um sistema pronto (homebrew do grupo, D&D 5e 2024) ou um modelo próprio que
// parte de um deles e muda atributos, perícias e seções. O mestre escolhe um por campanha.
import type { CampaignSystem } from "@fellowship/db";
import { ABILITIES, SKILLS } from "./dnd";
import { DEFAULT_SLOTS, normalizeSlots, type BodySlot } from "./equipment";
import { normalizeBlockConfig, type BlockConfig } from "./blocks";
import { dndTemplate, homebrewTemplate, templateFromBlocks } from "./ficha/convert";
import type { SheetTemplate } from "./ficha/model";
import { isTemplateV3, normalizeTemplate } from "./ficha/normalize";
import { presetById } from "./ficha/presets";

export interface DndAbilityDef {
  key: string;
  nome: string;
}
export interface DndSkillDef {
  key: string;
  nome: string;
  attr: string;
}

export const DND_SECTIONS = {
  combate: "Combate",
  salvaguardas: "Salvaguardas",
  pericias: "Perícias",
  ataques: "Ataques",
  magias: "Magias",
  caracteristicas: "Características e talentos",
  equipamento: "Equipamento",
  notas: "Proficiências, idiomas e notas",
} as const;
export type DndSection = keyof typeof DND_SECTIONS;

export const HB_SECTIONS = {
  habilidades: "Habilidades",
  pericias: "Perícias",
  vantagens: "Vantagens e desvantagens",
  corpo: "Corpo",
  kd: "K/D",
  artefatos: "Armas e artefatos",
  notas: "Notas",
} as const;
export type HbSection = keyof typeof HB_SECTIONS;

export interface DndConfig {
  abilities: DndAbilityDef[];
  skills: DndSkillDef[];
  sections: Record<DndSection, boolean>;
  /** Encaixes do corpo (onde os itens equipados ficam e quantos cabem). */
  slots: BodySlot[];
}

/**
 * Fórmulas do mestre. Preenchida, vale para todas as fichas da campanha (e o campo fica travado nelas);
 * vazia, cada ficha escreve a sua (número ou fórmula). Variáveis: {nivel} e os atributos pelo nome ({Força}).
 */
export interface HbFormulas {
  teste: string;
  hp: string;
  sp: string;
  xp: string;
}

export interface HbConfig {
  groups: Array<{ titulo: string; itens: string[] }>;
  /** Fórmula dos testes que fichas novas recebem (cada ficha pode mudar, se o mestre não travar em `formulas`). */
  formulaTeste: string;
  formulas: HbFormulas;
  sections: Record<HbSection, boolean>;
  slots: BodySlot[];
}

/** De onde o modelo veio (o formato salvo). Fichas antigas convertem a partir daqui. */
export type ModelSource =
  | { base: "dnd2024"; config: DndConfig }
  | { base: "homebrew"; config: HbConfig }
  | { base: "blocos"; config: BlockConfig }
  | { base: "arvore" };

/** Modelo de ficha da campanha: sempre uma árvore (D&D e homebrew convertidos na hora, sem mexer no banco). */
export interface SheetModel {
  templateId: string | null;
  name: string;
  config: SheetTemplate;
  source: ModelSource;
}

const allOn = <K extends string>(keys: Record<K, string>) => Object.fromEntries(Object.keys(keys).map((k) => [k, true])) as Record<K, boolean>;

export const SYSTEM_NAMES: Record<CampaignSystem, string> = { homebrew: "Homebrew do grupo", dnd2024: "D&D 5e (2024)", blocos: "Ficha própria" };

export function defaultDndConfig(): DndConfig {
  return { abilities: ABILITIES.map((a) => ({ key: a.key, nome: a.nome })), skills: SKILLS.map((s) => ({ ...s })), sections: allOn(DND_SECTIONS), slots: DEFAULT_SLOTS.map((s) => ({ ...s })) };
}

export function defaultHbConfig(): HbConfig {
  return {
    groups: [
      { titulo: "Físicos", itens: ["Força", "Destreza", "Agilidade", "Resistência", "Inteligência"] },
      { titulo: "Mentais", itens: ["Percepção", "Carisma", "Furtividade"] },
    ],
    formulaTeste: "1d20 + {total}",
    formulas: { teste: "", hp: "", sp: "", xp: "" },
    // K/D era só uma anotação de curiosidade: começa desligado (fica nas notas).
    sections: { ...allOn(HB_SECTIONS), kd: false },
    slots: DEFAULT_SLOTS.map((s) => ({ ...s })),
  };
}

const slug = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "")
    .slice(0, 12) || "x";

/** Completa e limpa a configuração salva (modelos antigos, campos faltando, chaves repetidas). */
export function normalizeConfig(system: CampaignSystem, raw: unknown): DndConfig | HbConfig {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  if (system === "dnd2024") {
    const base = defaultDndConfig();
    const abilities = Array.isArray(r.abilities)
      ? (r.abilities as DndAbilityDef[]).filter((a) => a && typeof a.nome === "string" && a.nome.trim()).map((a) => ({ key: a.key || slug(a.nome), nome: a.nome }))
      : base.abilities;
    const keys = new Set<string>();
    const uniq = abilities.filter((a) => (keys.has(a.key) ? false : (keys.add(a.key), true)));
    const skills = Array.isArray(r.skills)
      ? (r.skills as DndSkillDef[]).filter((s) => s && typeof s.nome === "string" && s.nome.trim()).map((s) => ({ key: s.key || slug(s.nome), nome: s.nome, attr: keys.has(s.attr) ? s.attr : (uniq[0]?.key ?? "for") }))
      : base.skills;
    return { abilities: uniq.length ? uniq : base.abilities, skills, sections: { ...base.sections, ...((r.sections as object) ?? {}) }, slots: r.slots ? normalizeSlots(r.slots) : base.slots };
  }
  const base = defaultHbConfig();
  const groups = Array.isArray(r.groups)
    ? (r.groups as HbConfig["groups"]).filter((g) => g && typeof g.titulo === "string").map((g) => ({ titulo: g.titulo, itens: Array.isArray(g.itens) ? g.itens.filter((i) => typeof i === "string") : [] }))
    : base.groups;
  return {
    groups,
    formulaTeste: typeof r.formulaTeste === "string" && r.formulaTeste.trim() ? r.formulaTeste : base.formulaTeste,
    formulas: { ...base.formulas, ...pickStrings(r.formulas) },
    sections: { ...base.sections, ...((r.sections as object) ?? {}) },
    slots: r.slots ? normalizeSlots(r.slots) : base.slots,
  };
}

function pickStrings(raw: unknown): Partial<HbFormulas> {
  if (!raw || typeof raw !== "object") return {};
  return Object.fromEntries(Object.entries(raw).filter(([k, v]) => ["teste", "hp", "sp", "xp"].includes(k) && typeof v === "string").map(([k, v]) => [k, (v as string).slice(0, 120)]));
}

/**
 * Modelo da campanha a partir do sistema e (se houver) do modelo próprio escolhido pelo mestre. Tudo vira árvore:
 * um modelo em árvore salvo, um modelo em blocos (v2) ou os sistemas prontos de antes (homebrew, D&D).
 */
export function sheetModel(system: CampaignSystem, template?: { id: string; name: string; base: CampaignSystem; config: unknown } | null): SheetModel {
  if (template?.base === "blocos") {
    if (isTemplateV3(template.config)) return { templateId: template.id, name: template.name, config: normalizeTemplate(template.config), source: { base: "arvore" } };
    const config = normalizeBlockConfig(template.config);
    return { templateId: template.id, name: template.name, config: templateFromBlocks(config), source: { base: "blocos", config } };
  }
  if (template) {
    if (template.base === "dnd2024") {
      const config = normalizeConfig("dnd2024", template.config) as DndConfig;
      return { templateId: template.id, name: template.name, config: dndTemplate(config), source: { base: "dnd2024", config } };
    }
    const config = normalizeConfig("homebrew", template.config) as HbConfig;
    return { templateId: template.id, name: template.name, config: homebrewTemplate(config), source: { base: "homebrew", config } };
  }
  if (system === "blocos") {
    const p = presetById("simples")!;
    return { templateId: null, name: p.nome, config: p.make(), source: { base: "arvore" } };
  }
  if (system === "dnd2024") {
    const config = defaultDndConfig();
    return { templateId: null, name: SYSTEM_NAMES.dnd2024, config: dndTemplate(config), source: { base: "dnd2024", config } };
  }
  const config = defaultHbConfig();
  return { templateId: null, name: SYSTEM_NAMES.homebrew, config: homebrewTemplate(config), source: { base: "homebrew", config } };
}

export { slug as templateKey };
