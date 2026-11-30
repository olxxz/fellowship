// Ficha em blocos: o modelo (montado pelo mestre, ou por qualquer pessoa num modelo dela) é uma lista de blocos;
// a ficha do personagem guarda só os valores. Serve para qualquer sistema: os que o app traz prontos viram modelos
// deste editor, e um sistema autoral ou que o app não tem se monta do zero, sem usar nada pronto.
import { SKILLS } from "./dnd";
import { DEFAULT_SLOTS, normalizeSlots, type BodySlot } from "./equipment";
import { evalFormula, normKey } from "./formula";
import { itemBonuses, type InventoryItem } from "./inventory";
import type { NoteBlock } from "./notes";

// ─────────────────────────────── Modelo ───────────────────────────────

/**
 * Campo de um bloco "campos" ou de uma entrada de "coleção".
 * - texto, numero, opcoes (escolha numa lista), marcador (sim/não);
 * - formula: valor calculado ({nivel} * 100), com a automação ligada; desligada, vira número escrito à mão;
 * - rolagem: fórmula com dados ("1d20 + {Força}"), com um botão de rolar.
 */
export type FieldType = "texto" | "numero" | "formula" | "opcoes" | "marcador" | "rolagem";
export interface FieldDef {
  id: string;
  /** Nome da variável nas fórmulas ({nivel}); sai do rótulo se vazio. */
  key: string;
  label: string;
  tipo: FieldType;
  formula?: string;
  opcoes?: string[];
  /** Falso: o jogador só lê (o mestre preenche). */
  jogadorEdita?: boolean;
}

export interface ResourceDef {
  id: string;
  key: string;
  label: string;
  cor: string;
  /** Máximo: número ou fórmula do modelo ("50 + {Resistência} * 10"). Vazio: cada ficha escreve o seu. */
  max?: string;
}

export interface AttributeDef {
  id: string;
  key: string;
  nome: string;
  grupo?: string;
}

export interface ListItemDef {
  id: string;
  key: string;
  nome: string;
  /** Atributo ligado (key): dá {total} e {mod} na fórmula. */
  atributo?: string;
}

interface BlockBase {
  id: string;
  titulo: string;
  /** Falso: o jogador só lê o bloco inteiro. */
  jogadorEdita?: boolean;
}

export type SheetBlock =
  | (BlockBase & { kind: "campos"; campos: FieldDef[] })
  | (BlockBase & { kind: "recursos"; recursos: ResourceDef[] })
  | (BlockBase & {
      kind: "atributos";
      atributos: AttributeDef[];
      /** Mostrar a coluna de bônus escrito à mão. */
      bonus: boolean;
      /** Modificador a partir do total ({valor}); ex.: D&D "floor(({valor} - 10) / 2)". Vazio: sem modificador. */
      mod?: string;
      /** Teste ao tocar no dado: {total}, {mod} e qualquer variável da ficha. */
      teste: string;
      /** Valor de um personagem novo (D&D: 10). */
      padrao?: number;
    })
  | (BlockBase & {
      kind: "lista";
      itens: ListItemDef[];
      /** Marcação por item (proficiente, treinado…): rótulo e quantos níveis (1 = sim/não; 2 = proficiente/especialista). */
      marcador?: { rotulo: string; niveis: number };
      /** Rolagem do item: {total} e {mod} do atributo ligado, {marcado} (0, 1, 2) e {bonus}. */
      formula: string;
    })
  | (BlockBase & {
      kind: "colecao";
      /** Campos de cada entrada (ex.: Nome, Nível, Custo, Fórmula, Descrição). O primeiro é o título. */
      campos: FieldDef[];
      /** Nome de uma entrada, para o botão de acrescentar ("Habilidade"). */
      item: string;
    })
  | (BlockBase & { kind: "texto"; placeholder?: string })
  | (BlockBase & { kind: "inventario"; dinheiro?: string })
  | (BlockBase & { kind: "corpo" })
  | (BlockBase & { kind: "armas" })
  | (BlockBase & { kind: "notas" });

export type BlockKind = SheetBlock["kind"];

export interface BlockConfig {
  versao: 2;
  blocos: SheetBlock[];
  slots: BodySlot[];
}

export const BLOCK_KINDS: Record<BlockKind, { nome: string; descricao: string; icon: string }> = {
  campos: { nome: "Campos", descricao: "Classe, nível, raça… Texto, número, fórmula, lista de opções.", icon: "pencil" },
  recursos: { nome: "Recursos com barra", descricao: "Vida, mana, estresse: atual / máximo, com fórmula.", icon: "heart" },
  atributos: { nome: "Atributos", descricao: "Valores com teste ao tocar no dado (e modificador, se o sistema usa).", icon: "dice" },
  lista: { nome: "Lista com rolagem", descricao: "Perícias, salvaguardas: cada item ligado a um atributo, com marcação.", icon: "check" },
  colecao: { nome: "Coleção", descricao: "Entradas que o jogador acrescenta: habilidades, magias, ataques, artefatos.", icon: "layers" },
  texto: { nome: "Texto", descricao: "Um campo de texto livre (história, aparência, idiomas).", icon: "book" },
  inventario: { nome: "Inventário", descricao: "Itens do compêndio ou avulsos, com dinheiro.", icon: "box" },
  corpo: { nome: "Corpo (encaixes)", descricao: "Onde os itens equipados ficam e quantos cabem.", icon: "shield" },
  armas: { nome: "Armas", descricao: "As armas do inventário, com atacar.", icon: "sword" },
  notas: { nome: "Notas", descricao: "Texto, imagens e gravações de voz.", icon: "sheet" },
};

// ─────────────────────────────── Ficha ───────────────────────────────

export interface CollectionEntry {
  id: string;
  valores: Record<string, string | number | boolean>;
}

export interface BlockSheet {
  v: 2;
  campos: Record<string, string | number | boolean>;
  recursos: Record<string, { atual: number; max?: number; maxFormula?: string }>;
  atributos: Record<string, { valor: number; bonus: number }>;
  /** Por "bloco:item": marcação (0, 1, 2) e bônus à mão. */
  listas: Record<string, { marcado: number; bonus: number }>;
  colecoes: Record<string, CollectionEntry[]>;
  textos: Record<string, string>;
  inventario?: InventoryItem[];
  dinheiro?: number;
  anotacoes?: NoteBlock[];
}

export const uid = () => crypto.randomUUID().slice(0, 8);
export const keyOf = (label: string) => normKey(label) || "campo";

export function emptyBlockSheet(): BlockSheet {
  return { v: 2, campos: {}, recursos: {}, atributos: {}, listas: {}, colecoes: {}, textos: {} };
}

export function normalizeBlockSheet(raw: unknown): BlockSheet {
  const s = (raw && typeof raw === "object" ? raw : {}) as Partial<BlockSheet>;
  const base = emptyBlockSheet();
  return {
    ...s,
    v: 2,
    campos: { ...base.campos, ...s.campos },
    recursos: { ...base.recursos, ...s.recursos },
    atributos: { ...base.atributos, ...s.atributos },
    listas: { ...base.listas, ...s.listas },
    colecoes: { ...base.colecoes, ...s.colecoes },
    textos: { ...base.textos, ...s.textos },
  };
}

// ─────────────────────────────── Cálculo ───────────────────────────────

export interface Computed {
  /** Variáveis por nome normalizado (para as fórmulas). */
  vars: Record<string, number>;
  attr: Record<string, { total: number; mod: number | null; itens: number; fontes: string }>;
  field: Record<string, number | null>;
  resourceMax: Record<string, { max: number; bonus: number; fontes: string; travado: boolean; formula?: string }>;
  listItem: Record<string, number>;
}

const num = (v: unknown) => (typeof v === "number" ? v : Number(v) || 0);

/**
 * Calcula a ficha: totais dos atributos (com os bônus dos itens, se a automação estiver ligada), modificadores,
 * campos de fórmula e máximos dos recursos. Faz três passadas para fórmulas que dependem umas das outras.
 */
export function computeSheet(config: BlockConfig, sheet: BlockSheet, automation: boolean): Computed {
  const bonuses = automation ? itemBonuses(sheet.inventario) : null;
  const out: Computed = { vars: {}, attr: {}, field: {}, resourceMax: {}, listItem: {} };
  const set = (k: string, v: number) => (out.vars[normKey(k)] = v);
  for (let pass = 0; pass < 3; pass++) {
    for (const b of config.blocos) {
      if (b.kind === "campos")
        for (const f of b.campos) {
          let v: number | null = null;
          if (f.tipo === "numero") v = num(sheet.campos[f.key]);
          else if (f.tipo === "marcador") v = sheet.campos[f.key] ? 1 : 0;
          else if (f.tipo === "formula") v = automation && f.formula ? evalFormula(f.formula, out.vars) : num(sheet.campos[f.key]);
          if (v === null) continue;
          const extra = bonuses ? [...new Set([normKey(f.label), normKey(f.key)])].reduce((n, k) => n + bonuses.get(k).total, 0) : 0;
          out.field[f.key] = v + extra;
          set(f.key, v + extra);
          set(f.label, v + extra);
        }
      if (b.kind === "atributos")
        for (const a of b.atributos) {
          const val = sheet.atributos[a.key] ?? { valor: b.padrao ?? 0, bonus: 0 };
          const items = bonuses ? bonuses.get(a.nome) : { total: 0, sources: [] };
          const total = num(val.valor) + (b.bonus ? num(val.bonus) : 0) + items.total;
          const mod = b.mod ? evalFormula(b.mod, { ...out.vars, valor: total }) : null;
          out.attr[a.key] = { total, mod, itens: items.total, fontes: items.sources.map((s) => `${s.valor >= 0 ? "+" : ""}${s.valor} de ${s.nome}`).join(", ") };
          set(a.key, total);
          set(a.nome, total);
          if (mod !== null) set(`${a.key}mod`, mod);
        }
      if (b.kind === "recursos")
        for (const r of b.recursos) {
          const val = sheet.recursos[r.key] ?? { atual: 0 };
          const travado = automation && !!r.max?.trim();
          const formula = travado ? r.max : automation ? val.maxFormula : undefined;
          const base = formula ? (evalFormula(formula, out.vars) ?? num(val.max)) : num(val.max ?? r.max);
          const extra = bonuses ? [...new Set([normKey(r.label), normKey(r.key)])].map((n) => bonuses.get(n)) : [];
          const bonus = extra.reduce((n, e) => n + e.total, 0);
          out.resourceMax[r.key] = { max: base + bonus, bonus, fontes: extra.flatMap((e) => e.sources.map((s) => s.nome)).join(", "), travado, formula };
          set(r.key, num(val.atual));
          set(`${r.key}max`, base + bonus);
        }
      if (b.kind === "lista")
        for (const it of b.itens) {
          const v = sheet.listas[`${b.id}:${it.id}`] ?? { marcado: 0, bonus: 0 };
          const a = it.atributo ? out.attr[it.atributo] : undefined;
          // Valor fixo do item (sem os dados): serve de variável ({Percepção} passiva) e aparece ao lado.
          const fixed = evalFormula(stripDice(b.formula), { ...out.vars, total: a?.total ?? 0, mod: a?.mod ?? a?.total ?? 0, marcado: v.marcado, bonus: v.bonus });
          out.listItem[`${b.id}:${it.id}`] = fixed ?? 0;
          set(it.key, fixed ?? 0);
        }
    }
  }
  return out;
}

/** Tira os dados da fórmula ("1d20 + {mod}" vira "0 + {mod}"), para o valor fixo. */
export const stripDice = (f: string) => f.replace(/\d*d\d+/gi, "0");

/** Troca as variáveis da fórmula pelos números (mantém os dados) para mandar à mesa. */
export function fillVars(formula: string, vars: Record<string, number>, local: Record<string, number> = {}) {
  return formula.replace(/\{([^}]*)\}/g, (_, k: string) => {
    const key = normKey(k);
    const v = key in local ? local[key] : vars[key];
    return String(Number.isFinite(v) ? v : 0);
  });
}

// ─────────────────────────────── Modelos prontos ───────────────────────────────

const field = (label: string, tipo: FieldType = "texto", extra: Partial<FieldDef> = {}): FieldDef => ({ id: uid(), key: keyOf(label), label, tipo, ...extra });
const attr = (nome: string, grupo?: string, key = keyOf(nome)): AttributeDef => ({ id: key, key, nome, grupo });

export const PRESETS: Record<string, { nome: string; descricao: string; make: () => BlockConfig }> = {
  zero: {
    nome: "Do zero",
    descricao: "Ficha vazia: você cria tudo (vida, atributos, o que o seu sistema tiver).",
    make: () => ({ versao: 2, slots: [], blocos: [] }),
  },
  simples: {
    nome: "Simples",
    descricao: "Para começar rápido: conceito, nível, vida, três atributos, inventário e notas.",
    make: () => ({
      versao: 2,
      slots: [
        { id: "cabeca", nome: "Cabeça", capacidade: 1 },
        { id: "peito", nome: "Peito", capacidade: 1 },
        { id: "maos", nome: "Mãos", capacidade: 2 },
        { id: "pernas", nome: "Pernas", capacidade: 1 },
        { id: "pes", nome: "Pés", capacidade: 1 },
      ],
      blocos: [
        { id: uid(), kind: "campos", titulo: "Personagem", campos: [field("Conceito"), field("Nível", "numero")] },
        { id: uid(), kind: "recursos", titulo: "Recursos", recursos: [{ id: uid(), key: "vida", label: "Vida", cor: "#e5534b" }] },
        { id: uid(), kind: "atributos", titulo: "Atributos", atributos: [attr("Corpo"), attr("Mente"), attr("Espírito")], bonus: false, teste: "1d20 + {total}" },
        { id: uid(), kind: "inventario", titulo: "Inventário", dinheiro: "Dinheiro" },
        { id: uid(), kind: "notas", titulo: "Notas" },
      ],
    }),
  },
  homebrew: {
    nome: "Homebrew do grupo",
    descricao: "A ficha do Bjørn: HP, SP, XP, atributos físicos e mentais, habilidades com nível, corpo e armas.",
    make: () => ({
      versao: 2,
      slots: DEFAULT_SLOTS.map((s) => ({ ...s })),
      blocos: [
        { id: "personagem", kind: "campos", titulo: "Personagem", campos: [field("Classe"), field("Tendência"), field("Nível", "numero")] },
        {
          id: "recursos",
          kind: "recursos",
          titulo: "Recursos",
          recursos: [
            { id: "hp", key: "hp", label: "HP", cor: "#e5534b" },
            { id: "sp", key: "sp", label: "SP", cor: "#5b8def" },
            { id: "xp", key: "xp", label: "XP", cor: "#d4a72c" },
          ],
        },
        {
          id: "atributos",
          kind: "atributos",
          titulo: "Atributos",
          bonus: true,
          teste: "1d20 + {total}",
          atributos: [
            ...["Força", "Destreza", "Agilidade", "Resistência", "Inteligência"].map((n) => attr(n, "Físicos")),
            ...["Percepção", "Carisma", "Furtividade"].map((n) => attr(n, "Mentais")),
          ],
        },
        {
          id: "habilidades",
          kind: "colecao",
          titulo: "Habilidades",
          item: "Habilidade",
          // "Nível" da habilidade é {hab} (o {nivel} continua sendo o do personagem).
          campos: [field("Nome"), field("Nível", "numero", { key: "hab" }), field("Custo"), field("Fórmula", "rolagem"), field("Descrição")],
        },
        { id: "pericias", kind: "colecao", titulo: "Perícias", item: "Perícia", campos: [field("Nome")] },
        { id: "vantagens", kind: "colecao", titulo: "Vantagens", item: "Vantagem", campos: [field("Nome")] },
        { id: "desvantagens", kind: "colecao", titulo: "Desvantagens", item: "Desvantagem", campos: [field("Nome")] },
        { id: "corpo", kind: "corpo", titulo: "Corpo" },
        { id: "armas", kind: "armas", titulo: "Armas e artefatos" },
        { id: "artefatos", kind: "colecao", titulo: "Artefatos", item: "Artefato", campos: [field("Nome"), field("Descrição")] },
        { id: "inventario", kind: "inventario", titulo: "Inventário", dinheiro: "Dinheiro" },
        { id: "notas", kind: "notas", titulo: "Notas" },
      ],
    }),
  },
  dnd: {
    nome: "D&D 5e (2024)",
    descricao: "Seis atributos com modificador, proficiência pelo nível, salvaguardas, 18 perícias, ataques e magias.",
    make: () => {
      const ab: Array<[string, string]> = [
        ["for", "Força"],
        ["des", "Destreza"],
        ["con", "Constituição"],
        ["int", "Inteligência"],
        ["sab", "Sabedoria"],
        ["car", "Carisma"],
      ];
      return {
        versao: 2,
        slots: DEFAULT_SLOTS.map((s) => ({ ...s })),
        blocos: [
          {
            id: "personagem",
            kind: "campos",
            titulo: "Personagem",
            campos: [
              field("Classe"),
              field("Espécie"),
              field("Antecedente"),
              field("Nível", "numero"),
              field("Proficiência", "formula", { formula: "2 + floor(({nivel} - 1) / 4)" }),
              field("CA", "numero"),
              field("Deslocamento", "numero"),
              field("Iniciativa", "rolagem", { formula: "1d20 + {desmod}" }),
            ],
          },
          {
            id: "recursos",
            kind: "recursos",
            titulo: "Pontos de vida",
            recursos: [
              { id: "pv", key: "pv", label: "PV", cor: "#e5534b" },
              { id: "pvtemp", key: "pvtemp", label: "PV temporários", cor: "#8e8cd8" },
            ],
          },
          { id: "atributos", kind: "atributos", titulo: "Atributos", bonus: false, padrao: 10, mod: "floor(({valor} - 10) / 2)", teste: "1d20 + {mod}", atributos: ab.map(([k, n]) => attr(n, undefined, k)) },
          {
            id: "salvaguardas",
            kind: "lista",
            titulo: "Salvaguardas",
            marcador: { rotulo: "Proficiente", niveis: 1 },
            formula: "1d20 + {mod} + {marcado} * {proficiencia} + {bonus}",
            itens: ab.map(([k, n]) => ({ id: k, key: `salva${k}`, nome: n, atributo: k })),
          },
          {
            id: "pericias",
            kind: "lista",
            titulo: "Perícias",
            marcador: { rotulo: "Proficiente (2×: especialista)", niveis: 2 },
            formula: "1d20 + {mod} + {marcado} * {proficiencia} + {bonus}",
            // Mesmas chaves da ficha antiga de D&D (a conversão leva as proficiências).
            itens: SKILLS.map((sk) => ({ id: sk.key, key: sk.key, nome: sk.nome, atributo: sk.attr })),
          },
          {
            id: "ataques",
            kind: "colecao",
            titulo: "Ataques",
            item: "Ataque",
            campos: [field("Nome"), field("Acerto", "rolagem"), field("Dano", "rolagem"), field("Tipo")],
          },
          {
            id: "magias",
            kind: "colecao",
            titulo: "Magias",
            item: "Magia",
            campos: [field("Nome"), field("Círculo", "numero"), field("Preparada", "marcador"), field("Efeito", "rolagem"), field("Descrição")],
          },
          { id: "caracteristicas", kind: "colecao", titulo: "Características e talentos", item: "Característica", campos: [field("Nome"), field("Descrição")] },
          { id: "corpo", kind: "corpo", titulo: "Equipado" },
          { id: "inventario", kind: "inventario", titulo: "Equipamento", dinheiro: "Peças de ouro" },
          { id: "proficiencias", kind: "texto", titulo: "Proficiências e idiomas" },
          { id: "notas", kind: "notas", titulo: "Notas" },
        ],
      };
    },
  },
};

/** Limpa o modelo salvo (campos faltando, chaves repetidas). */
export function normalizeBlockConfig(raw: unknown): BlockConfig {
  const r = (raw && typeof raw === "object" ? raw : {}) as Partial<BlockConfig>;
  const blocos = Array.isArray(r.blocos) ? (r.blocos as SheetBlock[]).filter((b) => b && typeof b.kind === "string" && b.kind in BLOCK_KINDS) : [];
  return { versao: 2, blocos, slots: r.slots ? normalizeSlots(r.slots) : [] };
}

/** É um modelo em blocos? */
export const isBlockConfig = (raw: unknown): boolean => !!raw && typeof raw === "object" && (raw as { versao?: number }).versao === 2;

// ─────────────────────────────── Conversão das fichas antigas ───────────────────────────────

const entry = (valores: CollectionEntry["valores"]): CollectionEntry => ({ id: uid(), valores });

/** Ficha antiga do homebrew → valores da ficha em blocos (modelo "Homebrew do grupo"): nada se perde. */
export function fromHomebrew(old: Record<string, unknown>): BlockSheet {
  const o = old as {
    classe?: string;
    tendencia?: string;
    nivel?: number;
    hp?: { atual: number; max: number; maxFormula?: string };
    sp?: { atual: number; max: number; maxFormula?: string };
    xp?: { atual: number; max: number; maxFormula?: string };
    atributos?: Array<{ itens: Array<{ nome: string; valor: number; bonus: number }> }>;
    habilidades?: Array<{ nome: string; nivel: number; custo: string; formula: string; descricao: string }>;
    pericias?: string[];
    vantagens?: string[];
    desvantagens?: string[];
    artefatos?: Array<{ nome: string; descricao: string }>;
    inventario?: InventoryItem[];
    dinheiro?: number;
    anotacoes?: NoteBlock[];
  };
  const s = emptyBlockSheet();
  s.campos = { classe: o.classe ?? "", tendencia: o.tendencia ?? "", nivel: o.nivel ?? 1 };
  for (const k of ["hp", "sp", "xp"] as const) if (o[k]) s.recursos[k] = { atual: o[k]!.atual, max: o[k]!.max, maxFormula: o[k]!.maxFormula };
  for (const g of o.atributos ?? []) for (const a of g.itens ?? []) s.atributos[keyOf(a.nome)] = { valor: a.valor ?? 0, bonus: a.bonus ?? 0 };
  s.colecoes.habilidades = (o.habilidades ?? []).map((h) => entry({ nome: h.nome, hab: h.nivel, custo: h.custo, formula: h.formula, descricao: h.descricao }));
  for (const k of ["pericias", "vantagens", "desvantagens"] as const) s.colecoes[k] = (o[k] ?? []).map((nome) => entry({ nome }));
  s.colecoes.artefatos = (o.artefatos ?? []).map((a) => entry({ nome: a.nome, descricao: a.descricao }));
  s.inventario = o.inventario;
  s.dinheiro = o.dinheiro;
  s.anotacoes = o.anotacoes;
  return s;
}

/** Ficha antiga de D&D → valores da ficha em blocos (modelo "D&D 5e"). */
export function fromDnd(old: Record<string, unknown>): BlockSheet {
  const o = old as {
    classe?: string;
    especie?: string;
    antecedente?: string;
    nivel?: number;
    ca?: number;
    deslocamento?: number;
    atributos?: Record<string, number>;
    salvaguardas?: string[];
    pericias?: Record<string, number>;
    pv?: { atual: number; max: number; temp: number };
    ataques?: Array<{ nome: string; bonus: number; dano: string; tipo: string }>;
    magias?: { lista?: Array<{ nome: string; nivel: number; preparada: boolean; descricao: string }> };
    caracteristicas?: Array<{ nome: string; descricao: string }>;
    proficiencias?: string;
    idiomas?: string;
    inventario?: InventoryItem[];
    moedas?: { po?: number };
    anotacoes?: NoteBlock[];
  };
  const s = emptyBlockSheet();
  s.campos = { classe: o.classe ?? "", especie: o.especie ?? "", antecedente: o.antecedente ?? "", nivel: o.nivel ?? 1, ca: o.ca ?? 10, deslocamento: o.deslocamento ?? 9 };
  for (const [k, v] of Object.entries(o.atributos ?? {})) s.atributos[k] = { valor: v, bonus: 0 };
  for (const k of o.salvaguardas ?? []) s.listas[`salvaguardas:${k}`] = { marcado: 1, bonus: 0 };
  for (const [k, v] of Object.entries(o.pericias ?? {})) if (v) s.listas[`pericias:${k}`] = { marcado: v, bonus: 0 };
  if (o.pv) {
    s.recursos.pv = { atual: o.pv.atual, max: o.pv.max };
    s.recursos.pvtemp = { atual: o.pv.temp, max: o.pv.temp };
  }
  s.colecoes.ataques = (o.ataques ?? []).map((a) => entry({ nome: a.nome, acerto: `1d20 + ${a.bonus}`, dano: a.dano, tipo: a.tipo }));
  s.colecoes.magias = (o.magias?.lista ?? []).map((m) => entry({ nome: m.nome, circulo: m.nivel, preparada: m.preparada, efeito: "", descricao: m.descricao }));
  s.colecoes.caracteristicas = (o.caracteristicas ?? []).map((c) => entry({ nome: c.nome, descricao: c.descricao }));
  s.textos.proficiencias = [o.proficiencias, o.idiomas ? `Idiomas: ${o.idiomas}` : ""].filter(Boolean).join("\n");
  s.inventario = o.inventario;
  s.dinheiro = o.moedas?.po;
  s.anotacoes = o.anotacoes;
  return s;
}
