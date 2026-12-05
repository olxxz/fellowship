import { describe, expect, it } from "vitest";
import { addNode, makeNode, mergeTabs, moveInto, splitIntoTabs, usedSingletons } from "./factory";
import { NODE_TYPES, type NodeType, type SheetTemplate } from "./model";
import { normalizeTemplate } from "./normalize";
import { PRESETS } from "./presets";
import { allNodes, findNode, keysInScope } from "./tree";
import { LOCALS, variablesAt } from "./variables";

const base = (): SheetTemplate =>
  normalizeTemplate({
    versao: 3,
    slots: [],
    moedas: [
      { id: "po", nome: "Ouro", sigla: "PO", valor: 1 },
      { id: "pp", nome: "Prata", sigla: "PP", valor: 0.1 },
    ],
    raiz: [
      { tipo: "grupo", id: "g", label: "Personagem", colunas: 2, filhos: [{ tipo: "numero", id: "nivel", key: "nivel", label: "Nível", padrao: 1 }] },
      { tipo: "recurso", id: "xp", key: "xp", label: "XP", cor: "#d4a72c", max: "{nivel} * 100", aparencia: { tipo: "barra" } },
      { tipo: "atributo", id: "for", key: "forca", label: "Força", padrao: 10, mod: "floor(({valor} - 10) / 2)", teste: "1d20 + {mod}" },
      {
        tipo: "repetidor",
        id: "hab",
        key: "habilidades",
        label: "Habilidades",
        item: "Habilidade",
        exibir: "cartoes",
        filhos: [
          { tipo: "texto", id: "hab-nome", key: "nome", label: "Nome" },
          { tipo: "numero", id: "hab-custo", key: "custo", label: "Custo", padrao: 0 },
          { tipo: "numero", id: "hab-nivel", key: "nivel", label: "Nível da habilidade", padrao: 1 },
        ],
      },
    ],
  });

describe("editor: variáveis de cada lugar", () => {
  it("na raiz: campos, derivados, moedas e dinheiro", () => {
    const { vars, lists } = variablesAt(base(), null);
    const keys = vars.map((v) => v.key);
    expect(keys).toEqual(expect.arrayContaining(["nivel", "xp", "xp_max", "forca", "forca_mod", "forca_base", "habilidades", "PO", "PP", "dinheiro"]));
    expect(vars.find((v) => v.key === "dinheiro")?.de).toContain("Ouro");
    expect(vars.find((v) => v.key === "nivel")?.grupo).toBe("ficha");
    // Campos de dentro da lista não aparecem na raiz; a lista sim, para soma() e contar().
    expect(keys).not.toContain("custo");
    expect(lists.map((l) => l.path)).toEqual(["habilidades", "habilidades.nome", "habilidades.custo", "habilidades.nivel"]);
  });

  it("dentro da lista: os da entrada primeiro, os de fora depois, e o de dentro vence quando repete", () => {
    const { vars } = variablesAt(base(), "hab");
    const keys = vars.map((v) => v.key);
    expect(keys.indexOf("custo")).toBeLessThan(keys.indexOf("xp"));
    expect(vars.filter((v) => v.key === "nivel")).toHaveLength(1);
    expect(vars.find((v) => v.key === "nivel")).toMatchObject({ de: "Nível da habilidade", grupo: "ficha" });
    expect(vars.find((v) => v.key === "xp")?.grupo).toBe("fora");
  });

  it("locais do campo vêm antes de tudo", () => {
    const { vars } = variablesAt(base(), null, LOCALS.pericia);
    expect(vars.slice(0, 4).map((v) => v.key)).toEqual(["total", "mod", "marca", "bonus"]);
    expect(vars[0]!.grupo).toBe("local");
  });

  it("dentro de um grupo enxerga a raiz inteira (grupo não é escopo)", () => {
    const keys = variablesAt(base(), "g").vars.map((v) => v.key);
    expect(keys).toEqual(expect.arrayContaining(["nivel", "xp", "forca"]));
  });
});

describe("editor: criar e mover", () => {
  it("todo tipo nasce válido e sobrevive à normalização", () => {
    let t = base();
    for (const tipo of Object.keys(NODE_TYPES) as NodeType[]) t = addNode(t, makeNode(tipo, t, null), null);
    const n = normalizeTemplate(t);
    expect(allNodes(n).length).toBe(allNodes(t).length);
    // Chaves na raiz sem repetição.
    const keys = allNodes(n)
      .filter((v) => v.repeaters.length === 0 && "key" in v.node)
      .map((v) => (v.node as { key: string }).key);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it("chave nova não repete a do escopo", () => {
    const t = base();
    const a = makeNode("numero", t, null);
    const t2 = addNode(t, a, null);
    const b = makeNode("numero", t2, null);
    expect(b).toHaveProperty("key");
    expect((b as { key: string }).key).not.toBe((a as { key: string }).key);
    // Cada lista é um escopo à parte: a chave vista lá é a da entrada.
    expect(keysInScope(t, "hab").has("custo")).toBe(true);
    expect(keysInScope(t, null).has("custo")).toBe(false);
  });

  it("o corpo traz os encaixes padrão e os especiais são um só", () => {
    const t = addNode(base(), makeNode("corpo", base(), null), null);
    expect(t.slots.length).toBeGreaterThan(0);
    expect(usedSingletons(t).has("corpo")).toBe(true);
    expect(usedSingletons(t).has("inventario")).toBe(false);
  });

  it("dividir e juntar abas preserva a ordem", () => {
    const t = base();
    const tabs = splitIntoTabs(t);
    expect(tabs.raiz).toHaveLength(1);
    expect(tabs.raiz[0]!.tipo).toBe("aba");
    expect(mergeTabs(tabs).raiz.map((n) => n.id)).toEqual(t.raiz.map((n) => n.id));
    expect(splitIntoTabs(tabs)).toBe(tabs);
  });

  it("mover para dentro da lista acerta a chave que passou a repetir", () => {
    const t = moveInto(base(), "nivel", "hab");
    const hab = findNode(t, "hab")!.node as { filhos: Array<{ key?: string }> };
    const keys = hab.filhos.map((f) => f.key);
    expect(keys.filter((k) => k === "nivel")).toHaveLength(1);
    expect(keys).toHaveLength(4);
    // Saiu do grupo.
    expect((findNode(t, "g")!.node as { filhos: unknown[] }).filhos).toHaveLength(0);
  });

  it("os pontos de partida são árvores válidas", () => {
    for (const p of PRESETS) {
      const t = p.make();
      expect(normalizeTemplate(t).raiz.length).toBe(t.raiz.length);
    }
  });
});

describe("arquivo de modelo", () => {
  it("exporta e importa de volta igual", async () => {
    const { parseTemplateFile, templateFile } = await import("./file");
    const t = base();
    const back = parseTemplateFile(templateFile("Meu", t));
    expect(back?.nome).toBe("Meu");
    expect(back?.modelo).toEqual(normalizeTemplate(t));
  });

  it("aceita a árvore solta e recusa o que não é modelo", async () => {
    const { parseTemplateFile } = await import("./file");
    expect(parseTemplateFile(JSON.stringify(base()))?.nome).toBeNull();
    expect(parseTemplateFile("não é json")).toBeNull();
    expect(parseTemplateFile(JSON.stringify({ versao: 3, raiz: [] }))).toBeNull();
    expect(parseTemplateFile("null")).toBeNull();
  });
});

describe("compêndio → lista da ficha", () => {
  it("cada campo pega o dado de mesmo nome, ou um parecido", async () => {
    const { entryFromCompendium } = await import("./compendium");
    const rep = {
      tipo: "repetidor" as const,
      id: "hab",
      key: "habilidades",
      label: "Habilidades",
      item: "Habilidade",
      exibir: "cartoes" as const,
      filhos: [
        { tipo: "texto" as const, id: "t", key: "titulo_da_hab", label: "Título" },
        { tipo: "numero" as const, id: "c", key: "custo", label: "Custo" },
        { tipo: "numero" as const, id: "n", key: "nivel", label: "Nível" },
        { tipo: "rolagem" as const, id: "r", key: "formula", label: "Rolar", formula: "" },
        { tipo: "texto" as const, id: "d", key: "descricao", label: "Descrição", varias: true },
      ],
    };
    const v = entryFromCompendium(rep, { name: "Sombra", summary: "Some nas sombras.", data: { custo: "2 SP", nivel: 1, rolagem: "1d20 + {destreza}" } });
    expect(v).toEqual({ t: "Sombra", c: 2, n: 1, r: "1d20 + {destreza}", d: "Some nas sombras." });
    // Rolagem com fórmula no modelo não guarda a do compêndio.
    const fixed = { ...rep, filhos: [{ tipo: "rolagem" as const, id: "r", key: "formula", label: "Rolar", formula: "1d20" }] };
    expect(entryFromCompendium(fixed, { name: "X", data: { rolagem: "1d6" } })).toEqual({});
  });
});
