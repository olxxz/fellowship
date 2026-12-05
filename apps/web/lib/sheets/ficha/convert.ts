// Conversões para a ficha em árvore: o formato em blocos (v2), as fichas antigas do homebrew e de D&D, e os
// modelos prontos. Os ids saem sempre iguais para a mesma entrada (determinísticos): um modelo antigo convertido
// toda vez que abre continua batendo com as fichas já salvas no formato novo.
import type { BlockConfig, BlockSheet, FieldDef, SheetBlock } from "../blocks";
import { fromDnd, fromHomebrew } from "../blocks";
import { DEFAULT_SLOTS } from "../equipment";
import { normKey } from "../expr";
import { notesOf } from "../notes";
import type { DndConfig, HbConfig } from "../template";
import type { CompendiumSource, Currency, ElementNode, Entry, SheetNode, SheetTemplate, SheetValues, TabNode, Value } from "./model";
import { normalizeTemplate } from "./normalize";
import { scopeNodes } from "./tree";

const keyOf = (label: string) => normKey(label) || "campo";
const LONG_TEXT = /descri|efeito|nota|hist[oó]ria|apar[eê]ncia/i;

// ─────────────────────────────── Blocos (v2) → árvore ───────────────────────────────

function fieldNode(f: FieldDef, id: string, long = false): ElementNode {
  const base = { id, key: f.key || keyOf(f.label), label: f.label, ...(f.jogadorEdita === false ? { soMestre: true } : {}) };
  switch (f.tipo) {
    case "numero":
      return { ...base, tipo: "numero" };
    case "formula":
      return { ...base, tipo: "formula", formula: f.formula ?? "" };
    case "opcoes":
      return { ...base, tipo: "opcoes", opcoes: f.opcoes ?? [] };
    case "marcador":
      return { ...base, tipo: "marcador" };
    case "rolagem":
      return { ...base, tipo: "rolagem", formula: f.formula ?? "" };
    default:
      return { ...base, tipo: "texto", ...(long || LONG_TEXT.test(f.label) ? { varias: true } : {}) };
  }
}

const repeaterKey = (b: SheetBlock) => keyOf(b.titulo) || b.id;

function blockNode(b: SheetBlock, moedas: Currency[]): SheetNode | null {
  const soMestre = b.jogadorEdita === false ? { soMestre: true } : {};
  switch (b.kind) {
    case "campos":
      return { tipo: "grupo", id: b.id, label: b.titulo, colunas: 3, ...soMestre, filhos: b.campos.map((f) => fieldNode(f, f.id)) };
    case "recursos":
      return {
        tipo: "grupo",
        id: b.id,
        label: b.titulo,
        colunas: Math.min(3, Math.max(1, b.recursos.length)),
        ...soMestre,
        filhos: b.recursos.map((r) => ({ tipo: "recurso", id: r.id, key: r.key, label: r.label, cor: r.cor, aparencia: { tipo: "barra" }, ...(r.max?.trim() ? { max: r.max } : {}) })),
      };
    case "atributos": {
      const attr = (a: (typeof b.atributos)[number]): ElementNode => ({
        tipo: "atributo",
        id: `${b.id}-${a.id}`,
        key: a.key,
        label: a.nome,
        ...(b.padrao !== undefined ? { padrao: b.padrao } : {}),
        ...(b.bonus ? { bonus: true } : {}),
        ...(b.mod?.trim() ? { mod: b.mod } : {}),
        teste: b.teste,
      });
      const groups = [...new Set(b.atributos.map((a) => a.grupo ?? ""))];
      if (groups.length > 1 || (groups.length === 1 && groups[0])) {
        return {
          tipo: "grupo",
          id: b.id,
          label: b.titulo,
          colunas: Math.min(2, groups.length),
          ...soMestre,
          filhos: groups.map((g, i) => ({ tipo: "grupo", id: `${b.id}-g${i}`, label: g || "Outros", colunas: 1, filhos: b.atributos.filter((a) => (a.grupo ?? "") === g).map(attr) })),
        };
      }
      return { tipo: "grupo", id: b.id, label: b.titulo, colunas: 2, ...soMestre, filhos: b.atributos.map(attr) };
    }
    case "lista":
      return {
        tipo: "grupo",
        id: b.id,
        label: b.titulo,
        colunas: 2,
        ...soMestre,
        filhos: b.itens.map((it) => ({
          tipo: "pericia",
          id: `${b.id}-${it.id}`,
          key: it.key,
          label: it.nome,
          niveis: b.marcador?.niveis ?? 0,
          ...(b.marcador?.rotulo ? { rotuloMarca: b.marcador.rotulo } : {}),
          ...(it.atributo ? { atributo: it.atributo } : {}),
          formula: b.formula,
        })),
      };
    case "colecao":
      return {
        tipo: "repetidor",
        id: b.id,
        key: repeaterKey(b),
        label: b.titulo,
        item: b.item,
        exibir: b.campos.length <= 1 ? "linhas" : "cartoes",
        ...sourceOf(b.titulo),
        ...soMestre,
        filhos: b.campos.map((f) => fieldNode(f, `${b.id}-${f.key || keyOf(f.label)}`)),
      };
    case "texto":
      return { tipo: "texto", id: b.id, key: keyOf(b.titulo), label: b.titulo, varias: true, ...(b.placeholder ? { placeholder: b.placeholder } : {}), ...soMestre };
    case "inventario":
      if (moedas.length === 0) moedas.push({ id: "moeda", nome: b.dinheiro?.trim() || "Dinheiro", sigla: siglaOf(b.dinheiro?.trim() || "Dinheiro"), valor: 1 });
      return { tipo: "inventario", id: b.id, label: b.titulo };
    case "corpo":
    case "armas":
    case "notas":
      return { tipo: b.kind, id: b.id, label: b.titulo };
    default:
      return null;
  }
}

function siglaOf(nome: string) {
  const words = nome.split(/\s+/).filter(Boolean);
  if (/pe[cç]as? de ouro/i.test(nome)) return "PO";
  return (words.length > 1 ? words.map((w) => w[0]).join("") : nome.slice(0, 3)).toUpperCase().slice(0, 4);
}

/** Listas com nome conhecido já puxam do compêndio ("Habilidades" puxa habilidades; "Magias", magias). */
function sourceOf(title: string): { fonte?: CompendiumSource[] } {
  const k = normKey(title);
  if (/magia|feitic|truque/.test(k)) return { fonte: ["magia"] };
  if (/habilidade|talento|poder|tecnica/.test(k)) return { fonte: ["habilidade"] };
  if (/vantage|desvantage/.test(k)) return { fonte: ["vantagem"] };
  if (/pericia/.test(k)) return { fonte: ["pericia"] };
  return {};
}

export function templateFromBlocks(c: BlockConfig): SheetTemplate {
  const moedas: Currency[] = [];
  const raiz = c.blocos.map((b) => blockNode(b, moedas)).filter((n): n is SheetNode => !!n);
  return normalizeTemplate({ versao: 3, raiz, slots: c.slots, moedas });
}

/**
 * Ficha em blocos (v2) → valores da árvore, guiado pelo modelo novo (e não pelo antigo): assim uma ficha v2 ainda
 * abre depois que o mestre salva o modelo de novo no formato em árvore. Casa pelas chaves da raiz e pelos ids que
 * a conversão do modelo gera (perícia "bloco-item", campo de coleção "colecao-campo").
 */
export function valuesFromV2(t: SheetTemplate, s: BlockSheet): SheetValues {
  const valores: Record<string, Value> = {};
  for (const n of scopeNodes(t.raiz as SheetNode[])) {
    switch (n.tipo) {
      case "texto":
        if (s.textos?.[n.id] !== undefined) valores[n.id] = s.textos[n.id]!;
        else if (s.campos?.[n.key] !== undefined) valores[n.id] = s.campos[n.key]!;
        break;
      case "numero":
      case "formula":
      case "opcoes":
      case "marcador":
      case "rolagem":
        if (s.campos?.[n.key] !== undefined) valores[n.id] = s.campos[n.key]!;
        break;
      case "recurso":
        if (s.recursos?.[n.key]) valores[n.id] = { ...s.recursos[n.key]! };
        break;
      case "atributo":
        if (s.atributos?.[n.key]) valores[n.id] = { ...s.atributos[n.key]! };
        break;
      case "pericia": {
        // O id é "bloco-item"; o valor antigo ficava em "bloco:item".
        for (let i = n.id.indexOf("-"); i > 0; i = n.id.indexOf("-", i + 1)) {
          const l = s.listas?.[`${n.id.slice(0, i)}:${n.id.slice(i + 1)}`];
          if (l) {
            valores[n.id] = { marca: l.marcado ?? 0, bonus: l.bonus ?? 0 };
            break;
          }
        }
        break;
      }
      case "repetidor": {
        const entries = s.colecoes?.[n.id];
        if (!entries) break;
        const prefix = `${n.id}-`;
        const fields = n.filhos.flatMap((c) => ("key" in c ? [{ id: c.id, old: c.id.startsWith(prefix) ? c.id.slice(prefix.length) : c.key }] : []));
        valores[n.id] = entries.map(
          (e): Entry => ({ id: e.id, valores: Object.fromEntries(fields.flatMap((fd) => (e.valores?.[fd.old] === undefined ? [] : [[fd.id, e.valores[fd.old]!]]))) }),
        );
        break;
      }
    }
  }
  const out: SheetValues = { v: 3, valores };
  if (s.inventario) out.inventario = s.inventario;
  if (typeof s.dinheiro === "number") {
    const base = t.moedas.find((m) => m.id === "moeda") ?? t.moedas.find((m) => m.valor === 1) ?? t.moedas[0];
    out.dinheiro = { [base?.id ?? "moeda"]: s.dinheiro };
  }
  if (s.anotacoes) out.anotacoes = s.anotacoes;
  return out;
}

// ─────────────────────────────── Fichas antigas → blocos (ids fixos) ───────────────────────────────

const f = (label: string, tipo: FieldDef["tipo"] = "texto", extra: Partial<FieldDef> = {}): FieldDef => {
  const key = extra.key ?? keyOf(label);
  return { id: key, key, label, tipo, ...extra };
};

/** O homebrew do grupo como blocos, a partir da configuração do mestre (atributos, seções, fórmulas). */
export function homebrewBlocks(cfg: HbConfig): BlockConfig {
  const fm = cfg.formulas;
  const on = cfg.sections;
  const blocos: SheetBlock[] = [
    { id: "personagem", kind: "campos", titulo: "Personagem", campos: [f("Classe"), f("Tendência"), f("Nível", "numero")] },
    {
      id: "recursos",
      kind: "recursos",
      titulo: "Recursos",
      recursos: [
        { id: "hp", key: "hp", label: "HP", cor: "#e5534b", ...(fm.hp.trim() ? { max: fm.hp } : {}) },
        { id: "sp", key: "sp", label: "SP", cor: "#5b8def", ...(fm.sp.trim() ? { max: fm.sp } : {}) },
        // XP do grupo: {nivel} * 100, e ao chegar no máximo sobe de nível (ver homebrewTemplate).
        { id: "xp", key: "xp", label: "XP", cor: "#d4a72c", max: fm.xp.trim() || "{nivel} * 100" },
      ],
    },
    {
      id: "atributos",
      kind: "atributos",
      titulo: "Atributos",
      bonus: true,
      teste: fm.teste.trim() || cfg.formulaTeste || "1d20 + {total}",
      atributos: cfg.groups.flatMap((g) => g.itens.map((nome) => ({ id: keyOf(nome), key: keyOf(nome), nome, grupo: g.titulo }))),
    },
  ];
  if (on.habilidades)
    blocos.push({ id: "habilidades", kind: "colecao", titulo: "Habilidades", item: "Habilidade", campos: [f("Nome"), f("Nível", "numero", { key: "hab" }), f("Custo"), f("Fórmula", "rolagem"), f("Descrição")] });
  if (on.pericias) blocos.push({ id: "pericias", kind: "colecao", titulo: "Perícias", item: "Perícia", campos: [f("Nome")] });
  if (on.vantagens) {
    blocos.push({ id: "vantagens", kind: "colecao", titulo: "Vantagens", item: "Vantagem", campos: [f("Nome")] });
    blocos.push({ id: "desvantagens", kind: "colecao", titulo: "Desvantagens", item: "Desvantagem", campos: [f("Nome")] });
  }
  if (on.corpo) blocos.push({ id: "corpo", kind: "corpo", titulo: "Corpo" });
  if (on.artefatos) {
    blocos.push({ id: "armas", kind: "armas", titulo: "Armas" });
    blocos.push({ id: "artefatos", kind: "colecao", titulo: "Artefatos", item: "Artefato", campos: [f("Nome"), f("Descrição")] });
  }
  blocos.push({ id: "inventario", kind: "inventario", titulo: "Inventário", dinheiro: "Dinheiro" });
  if (on.notas) blocos.push({ id: "notas", kind: "notas", titulo: "Notas" });
  return { versao: 2, slots: cfg.slots, blocos };
}

/** D&D 5e (2024) como blocos, a partir da configuração do mestre (atributos, perícias, seções). */
export function dndBlocks(cfg: DndConfig): BlockConfig {
  const on = cfg.sections;
  const proficient = "1d20 + {mod} + {marcado} * {proficiencia} + {bonus}";
  const blocos: SheetBlock[] = [
    {
      id: "personagem",
      kind: "campos",
      titulo: "Personagem",
      campos: [f("Classe"), f("Espécie"), f("Antecedente"), f("Nível", "numero"), f("Proficiência", "formula", { formula: "2 + floor(({nivel} - 1) / 4)" })],
    },
  ];
  if (on.combate) {
    blocos.push({ id: "combate", kind: "campos", titulo: "Combate", campos: [f("CA", "numero"), f("Deslocamento", "numero"), f("Iniciativa", "rolagem", { formula: "1d20 + {desmod}" })] });
    blocos.push({
      id: "recursos",
      kind: "recursos",
      titulo: "Pontos de vida",
      recursos: [
        { id: "pv", key: "pv", label: "PV", cor: "#e5534b" },
        { id: "pvtemp", key: "pvtemp", label: "PV temporários", cor: "#8e8cd8" },
      ],
    });
  }
  blocos.push({ id: "atributos", kind: "atributos", titulo: "Atributos", bonus: false, padrao: 10, mod: "floor(({valor} - 10) / 2)", teste: "1d20 + {mod}", atributos: cfg.abilities.map((a) => ({ id: a.key, key: a.key, nome: a.nome })) });
  if (on.salvaguardas)
    blocos.push({
      id: "salvaguardas",
      kind: "lista",
      titulo: "Salvaguardas",
      marcador: { rotulo: "Proficiente", niveis: 1 },
      formula: proficient,
      itens: cfg.abilities.map((a) => ({ id: a.key, key: `salva${a.key}`, nome: a.nome, atributo: a.key })),
    });
  if (on.pericias)
    blocos.push({ id: "pericias", kind: "lista", titulo: "Perícias", marcador: { rotulo: "Proficiente (2: especialista)", niveis: 2 }, formula: proficient, itens: cfg.skills.map((s) => ({ id: s.key, key: s.key, nome: s.nome, atributo: s.attr })) });
  if (on.ataques) blocos.push({ id: "ataques", kind: "colecao", titulo: "Ataques", item: "Ataque", campos: [f("Nome"), f("Acerto", "rolagem"), f("Dano", "rolagem"), f("Tipo")] });
  if (on.magias)
    blocos.push({ id: "magias", kind: "colecao", titulo: "Magias", item: "Magia", campos: [f("Nome"), f("Círculo", "numero"), f("Preparada", "marcador"), f("Efeito", "rolagem"), f("Descrição")] });
  if (on.caracteristicas) blocos.push({ id: "caracteristicas", kind: "colecao", titulo: "Características e talentos", item: "Característica", campos: [f("Nome"), f("Descrição")] });
  if (on.equipamento) {
    blocos.push({ id: "corpo", kind: "corpo", titulo: "Equipado" });
    blocos.push({ id: "inventario", kind: "inventario", titulo: "Equipamento", dinheiro: "Peças de ouro" });
  }
  if (on.notas) {
    blocos.push({ id: "proficiencias", kind: "texto", titulo: "Proficiências e idiomas" });
    blocos.push({ id: "notas", kind: "notas", titulo: "Notas" });
  }
  return { versao: 2, slots: cfg.slots, blocos };
}

// ─────────────────────────────── Modelos na árvore ───────────────────────────────

/** Agrupa os nós soltos em abas (pelos ids); o que sobrar vai para a primeira. */
function intoTabs(t: SheetTemplate, tabs: Array<{ id: string; label: string; ids: string[] }>): SheetTemplate {
  const nodes = t.raiz as SheetNode[];
  const used = new Set<string>();
  const out: TabNode[] = tabs.map((tab) => {
    const filhos = tab.ids.flatMap((id) => nodes.filter((n) => n.id === id));
    filhos.forEach((n) => used.add(n.id));
    return { tipo: "aba", id: tab.id, label: tab.label, filhos };
  });
  const rest = nodes.filter((n) => !used.has(n.id));
  if (rest.length) out[0]!.filhos.push(...rest);
  return { ...t, raiz: out.filter((tab) => tab.filhos.length > 0) };
}

const mapTree = (t: SheetTemplate, fn: (n: SheetNode) => SheetNode): SheetTemplate => {
  const go = (n: SheetNode): SheetNode => {
    const m = fn(n);
    return "filhos" in m ? ({ ...m, filhos: m.filhos.map(go) } as SheetNode) : m;
  };
  return { ...t, raiz: t.raiz.map((n) => (n.tipo === "aba" ? { ...n, filhos: n.filhos.map(go) } : go(n))) };
};

export function homebrewTemplate(cfg: HbConfig): SheetTemplate {
  let t = templateFromBlocks(homebrewBlocks(cfg));
  t = mapTree(t, (n) => {
    if (n.id === "nivel") return { ...n, tipo: "numero", min: "1", padrao: 1 } as SheetNode;
    if (n.id === "xp" && n.tipo === "recurso") return { ...n, regra: { alvo: "nivel", passo: 1, desce: true } };
    if (n.id === "hp" && n.tipo === "recurso") return { ...n, aparencia: { tipo: "barra" } };
    return n;
  });
  return intoTabs(t, [
    { id: "aba-ficha", label: "Ficha", ids: ["personagem", "recursos", "atributos"] },
    { id: "aba-habilidades", label: "Habilidades", ids: ["habilidades", "pericias", "vantagens", "desvantagens"] },
    { id: "aba-equipamento", label: "Equipamento", ids: ["corpo", "armas", "artefatos", "inventario"] },
    { id: "aba-notas", label: "Notas", ids: ["notas"] },
  ]);
}

export function dndTemplate(cfg: DndConfig): SheetTemplate {
  let t = templateFromBlocks(dndBlocks(cfg));
  // Moedas de D&D com as cotações (a peça de ouro é a base; a "moeda" antiga vira PO).
  t = {
    ...t,
    moedas: [
      { id: "moeda", nome: "Peças de ouro", sigla: "PO", valor: 1 },
      { id: "pp", nome: "Peças de prata", sigla: "PP", valor: 0.1 },
      { id: "pc", nome: "Peças de cobre", sigla: "PC", valor: 0.01 },
      { id: "pe", nome: "Peças de electro", sigla: "PE", valor: 0.5 },
      { id: "pl", nome: "Peças de platina", sigla: "PL", valor: 10 },
    ],
  };
  t = mapTree(t, (n) => {
    if (n.id === "nivel") return { ...n, tipo: "numero", min: "1", max: "20", padrao: 1 } as SheetNode;
    if (n.id === "combate" && n.tipo === "grupo")
      return {
        ...n,
        filhos: [
          ...n.filhos,
          { tipo: "trilha", id: "morte-sucessos", key: "mortesucessos", label: "Testes de morte: sucessos", max: "3", cor: "#3fb950", aparencia: { tipo: "icones", icone: { nome: "circulo" } } },
          { tipo: "trilha", id: "morte-falhas", key: "mortefalhas", label: "Testes de morte: falhas", max: "3", cor: "#e5534b", aparencia: { tipo: "icones", icone: { nome: "caveira" } } },
        ],
      };
    return n;
  });
  return intoTabs(t, [
    { id: "aba-ficha", label: "Ficha", ids: ["personagem", "combate", "recursos", "atributos", "salvaguardas"] },
    { id: "aba-pericias", label: "Perícias", ids: ["pericias"] },
    { id: "aba-combate", label: "Ataques e magias", ids: ["ataques", "magias"] },
    { id: "aba-equipamento", label: "Equipamento", ids: ["corpo", "inventario"] },
    { id: "aba-notas", label: "Notas", ids: ["caracteristicas", "proficiencias", "notas"] },
  ]);
}

/** Notas de fichas antigas (texto das notas, K/D e gravações de voz viram notas da lista). */
const legacyNotes = (old: Record<string, unknown>, text: boolean) => (Array.isArray(old.anotacoes) ? undefined : notesOf(old as Parameters<typeof notesOf>[0], text));

/** Ficha antiga do homebrew → árvore (o original fica em `legado`). */
export function homebrewValues(t: SheetTemplate, old: Record<string, unknown>): SheetValues {
  const out: SheetValues = { ...valuesFromV2(t, fromHomebrew(old)), legado: { template: "homebrew", sheet: old } };
  const notes = legacyNotes(old, true);
  if (notes?.length) out.anotacoes = notes;
  return out;
}

/** Ficha antiga de D&D → árvore, com as cinco moedas (a peça de ouro é a moeda "moeda"). */
export function dndValues(t: SheetTemplate, old: Record<string, unknown>): SheetValues {
  const out: SheetValues = { ...valuesFromV2(t, fromDnd(old)), legado: { template: "dnd2024", sheet: old } };
  const coins = (old.moedas && typeof old.moedas === "object" ? old.moedas : {}) as Record<string, unknown>;
  const ids = new Set(t.moedas.map((m) => m.id));
  const dinheiro: Record<string, number> = {};
  for (const [k, v] of Object.entries(coins)) {
    const id = k === "po" ? "moeda" : k;
    if (ids.has(id) && typeof v === "number" && v) dinheiro[id] = v;
  }
  if (Object.keys(dinheiro).length) out.dinheiro = dinheiro;
  const notes = legacyNotes(old, false);
  if (notes?.length) out.anotacoes = notes;
  return out;
}

export const DEFAULT_BODY = () => DEFAULT_SLOTS.map((s) => ({ ...s }));
