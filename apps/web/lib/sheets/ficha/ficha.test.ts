import { describe, expect, it } from "vitest";
import { PRESETS as BLOCK_PRESETS, type BlockSheet } from "../blocks";
import { defaultDndConfig, defaultHbConfig } from "../template";
import { computeSheet } from "./compute";
import { dndTemplate, dndValues, homebrewTemplate, homebrewValues, templateFromBlocks, valuesFromV2 } from "./convert";
import type { SheetTemplate, SheetValues } from "./model";
import { loadValues } from "./load";
import { normalizeTemplate } from "./normalize";
import { presetById } from "./presets";
import { allNodes, cloneNode, findNode, insertNode, keysInScope, moveSibling, removeNode } from "./tree";
import { addEntry, applyOverflow, bandFor, grant, rollFor, setValue } from "./values";

const sheet = (valores: SheetValues["valores"] = {}, extra: Partial<SheetValues> = {}): SheetValues => ({ v: 3, valores, ...extra });

describe("ficha em árvore: cálculo", () => {
  const t: SheetTemplate = normalizeTemplate({
    versao: 3,
    moedas: [
      { id: "po", nome: "Ouro", sigla: "PO", valor: 1 },
      { id: "pp", nome: "Prata", sigla: "PP", valor: 0.1 },
    ],
    raiz: [
      {
        tipo: "grupo",
        id: "g",
        label: "Personagem",
        colunas: 2,
        filhos: [
          { tipo: "texto", id: "classe", key: "classe", label: "Classe" },
          { tipo: "numero", id: "nivel", key: "nivel", label: "Nível", padrao: 1, min: "1" },
          // Grupo dentro de grupo.
          { tipo: "grupo", id: "g2", label: "Dentro", colunas: 1, filhos: [{ tipo: "atributo", id: "for", key: "forca", label: "Força", padrao: 10, mod: "floor(({valor} - 10) / 2)", teste: "1d20 + {mod}" }] },
        ],
      },
      { tipo: "recurso", id: "xp", key: "xp", label: "XP", cor: "#d4a72c", max: "{nivel} * 100", aparencia: { tipo: "barra" }, regra: { alvo: "nivel", passo: 1, desce: true } },
      { tipo: "formula", id: "carga", key: "carga", label: "Carga", formula: "soma(itens.peso)" },
      { tipo: "formula", id: "magos", key: "mago", label: "É mago", formula: '{classe} = "Mago"' },
      {
        tipo: "repetidor",
        id: "itens",
        key: "itens",
        label: "Itens",
        item: "Item",
        exibir: "linhas",
        filhos: [
          { tipo: "texto", id: "nome", key: "nome", label: "Nome" },
          { tipo: "numero", id: "peso", key: "peso", label: "Peso" },
          { tipo: "formula", id: "dobro", key: "dobro", label: "Dobro", formula: "{peso} * 2 + {nivel}" },
        ],
      },
      { tipo: "pericia", id: "atl", key: "atletismo", label: "Atletismo", atributo: "forca", niveis: 2, formula: "1d20 + {mod} + {marca} * 2 + {bonus}" },
      { tipo: "rolagem", id: "pbta", key: "mover", label: "Mover", formula: "2d6 + {forcamod}", faixas: [{ ate: "6", nome: "Falha" }, { de: "7", ate: "9", nome: "Sim, mas" }, { de: "10", nome: "Sucesso" }] },
    ],
  });

  it("calcula grupos dentro de grupos, listas, somas, textos e moedas", () => {
    let s = sheet({ classe: "Mago", nivel: 3, for: { valor: 14, bonus: 0 }, atl: { marca: 1, bonus: 1 } }, { dinheiro: { po: 2, pp: 15 } });
    s = addEntry(s, [], "itens", { nome: "Corda", peso: 2 }).sheet;
    s = addEntry(s, [], "itens", { nome: "Escudo", peso: 3 }).sheet;
    const c = computeSheet(t, s, true);
    expect(c.root.get("forcamod")).toBe(2);
    expect(c.root.get("carga")).toBe(5);
    expect(c.root.get("mago")).toBe(1);
    expect(c.root.get("itens")).toBe(2);
    expect(c.root.get("dinheiro")).toBe(3.5);
    expect(c.root.nodes.xp!.max).toBe(300);
    expect(c.root.nodes.atl!.valor).toBe(5); // 2 + 1*2 + 1
    // Na ordem da lista (as chaves de c.entries são ids aleatórios: um id só de dígitos mudaria a ordem do objeto).
    const entries = (s.valores.itens as Array<{ id: string }>).map((e) => c.entries[e.id]!);
    expect(entries.map((e) => e.get("dobro"))).toEqual([7, 9]); // a entrada enxerga {nivel} da raiz
  });

  it("transbordo: XP passa do máximo e sobe o nível quantas vezes precisar; perder XP desce", () => {
    // Nível 1 (máx 100): 350 → nível 2 com 250 (máx 200) → nível 3 com 50 (máx 300).
    let s = sheet({ nivel: 1, xp: { atual: 350 } });
    s = applyOverflow(t, s, true);
    expect(s.valores.nivel).toBe(3);
    expect(s.valores.xp).toEqual({ atual: 50 });
    // Perde 80 de XP: nível 2 com 270 (= -30 + 300? não: o máximo do nível 2 é 200 → 170).
    s = setValue(s, [], "xp", { atual: -30 });
    s = applyOverflow(t, s, true);
    expect(s.valores.nivel).toBe(2);
    expect(s.valores.xp).toEqual({ atual: 170 });
    // Sem automação, nada muda.
    expect(applyOverflow(t, sheet({ nivel: 1, xp: { atual: 500 } }), false).valores.nivel).toBe(1);
  });

  it("o mestre dá XP", () => {
    const s = grant(t, sheet({ nivel: 1, xp: { atual: 90 } }), "XP", 20, true)!;
    expect(s.valores.nivel).toBe(2);
    expect(s.valores.xp).toEqual({ atual: 10 });
    expect(grant(t, sheet(), "inexistente", 5, true)).toBeNull();
  });

  it("monta as rolagens e acha a faixa", () => {
    const s = sheet({ for: { valor: 16, bonus: 0 }, atl: { marca: 2, bonus: 0 } });
    const c = computeSheet(t, s, true);
    const atl = findNode(t, "atl")!.node;
    expect(rollFor(atl as never, c, s)!.formula).toBe("1d20 + 3 + 2 * 2 + 0");
    const mover = findNode(t, "pbta")!.node;
    const req = rollFor(mover as never, c, s)!;
    expect(req.formula).toBe("2d6 + 3");
    expect(bandFor(8, req.faixas, c, req)?.nome).toBe("Sim, mas");
    expect(bandFor(12, req.faixas, c, req)?.nome).toBe("Sucesso");
    expect(bandFor(3, req.faixas, c, req)?.nome).toBe("Falha");
  });
});

describe("ficha em árvore: editar o modelo", () => {
  it("insere, move para dentro de grupos, não deixa pôr um grupo dentro dele mesmo, clona sem repetir chaves", () => {
    let t = presetById("simples")!.make();
    const vida = findNode(t, "vida")!.node;
    t = insertNode(t, vida, "personagem", 0);
    expect(findNode(t, "vida")!.parent!.id).toBe("personagem");
    const before = JSON.stringify(t);
    expect(JSON.stringify(insertNode(t, findNode(t, "personagem")!.node, "personagem"))).toBe(before);
    t = moveSibling(t, "vida", 1);
    expect((findNode(t, "personagem")!.node as { filhos: Array<{ id: string }> }).filhos.map((n) => n.id)).toEqual(["conceito", "vida", "nivel"]);
    const copy = cloneNode(findNode(t, "atributos")!.node, keysInScope(t, null));
    t = insertNode(t, copy, null);
    const keys = allNodes(t).flatMap((v) => ("key" in v.node ? [(v.node as { key: string }).key] : []));
    expect(new Set(keys).size).toBe(keys.length);
    t = removeNode(t, "personagem");
    expect(findNode(t, "vida")).toBeNull();
  });

  it("limpa o que vem de fora: tipo desconhecido sai, chave repetida muda, um inventário só", () => {
    const t = normalizeTemplate({
      versao: 3,
      raiz: [
        { tipo: "numero", id: "a", key: "x", label: "A" },
        { tipo: "numero", id: "a", key: "x", label: "B" },
        { tipo: "foguete", id: "c", label: "C" },
        { tipo: "inventario", id: "i1", label: "I" },
        { tipo: "inventario", id: "i2", label: "I" },
      ],
    });
    expect(t.raiz).toHaveLength(3);
    expect(t.raiz.map((n) => ("key" in n ? n.key : n.id))).toEqual(["x", "x2", "i1"]);
    expect(new Set(t.raiz.map((n) => n.id)).size).toBe(3);
  });
});

describe("ficha em árvore: conversões", () => {
  it("blocos (v2) → árvore, sem perder valores", () => {
    const cfg = BLOCK_PRESETS.homebrew!.make();
    const old: BlockSheet = {
      v: 2,
      campos: { classe: "Bárbaro", nivel: 4 },
      recursos: { hp: { atual: 30, max: 40 } },
      atributos: { forca: { valor: 12, bonus: 1 } },
      listas: {},
      colecoes: { habilidades: [{ id: "e1", valores: { nome: "Fúria", hab: 2 } }] },
      textos: {},
      dinheiro: 15,
    };
    const t = templateFromBlocks(cfg);
    const v = valuesFromV2(t, old);
    const c = computeSheet(t, v, true);
    expect(c.root.get("classe")).toBe("Bárbaro");
    expect(c.root.get("forca")).toBe(13);
    expect(c.root.get("hp")).toBe(30);
    expect(c.root.get("habilidades")).toBe(1);
    expect(Object.values(c.entries)[0]!.get("hab")).toBe(2);
    expect(c.root.get("dinheiro")).toBe(15);
  });

  it("homebrew antigo → árvore, com XP que sobe o nível", () => {
    const cfg = defaultHbConfig();
    const t = homebrewTemplate(cfg);
    const v = homebrewValues(t, {
      classe: "Ladino",
      nivel: 2,
      hp: { atual: 20, max: 25 },
      xp: { atual: 150, max: 200 },
      atributos: [{ titulo: "Físicos", itens: [{ nome: "Destreza", valor: 6, bonus: 0 }] }],
      habilidades: [{ nome: "Sombra", nivel: 1, custo: "2 SP", formula: "1d6", descricao: "" }],
      dinheiro: 40,
    });
    expect(v.legado?.template).toBe("homebrew");
    const c = computeSheet(t, v, true);
    expect(c.root.get("destreza")).toBe(6);
    expect(c.root.nodes.xp!.max).toBe(200);
    const up = grant(t, v, "xp", 60, true)!;
    expect(up.valores.nivel).toBe(3);
    expect(up.valores.xp).toMatchObject({ atual: 10 });
    expect(t.raiz.every((n) => n.tipo === "aba")).toBe(true);
  });

  it("lê a ficha guardada em qualquer formato e dá XP por cima (o caminho do mestre)", () => {
    const t = homebrewTemplate(defaultHbConfig());
    const legacy = { classe: "Ladino", nivel: 1, xp: { atual: 90, max: 100 } };
    const v = loadValues(t, legacy, "homebrew");
    expect(v.legado?.template).toBe("homebrew");
    const up = grant(t, v, "xp", 30, true)!;
    expect(up.valores.nivel).toBe(2);
    // Gravada como v3, volta igual.
    expect(loadValues(t, JSON.parse(JSON.stringify(up)), "blocos")).toEqual(up);
    // Sem a variável, nada muda.
    expect(grant(t, v, "nao_existe", 10, true)).toBeNull();
  });

  it("D&D antigo → árvore: proficiências, perícias e moedas", () => {
    const cfg = defaultDndConfig();
    const t = dndTemplate(cfg);
    const v = dndValues(t, { nivel: 5, atributos: { des: 16, for: 10 }, salvaguardas: ["des"], pericias: { furtividade: 2 }, pv: { atual: 30, max: 38, temp: 0 }, moedas: { po: 12 } });
    const c = computeSheet(t, v, true);
    expect(c.root.get("proficiencia")).toBe(3);
    expect(c.root.get("desmod")).toBe(3);
    expect(c.root.get("salvades")).toBe(6); // 3 + 1 * 3
    expect(c.root.get("furtividade")).toBe(9); // 3 + 2 * 3
    expect(c.root.get("po")).toBe(12);
  });

  it("os modelos prontos são válidos (normalizar não muda nada)", () => {
    for (const id of ["zero", "simples", "homebrew", "dnd"]) {
      const t = presetById(id)!.make();
      expect(normalizeTemplate(JSON.parse(JSON.stringify(t)))).toEqual(normalizeTemplate(t));
      expect(JSON.parse(JSON.stringify(normalizeTemplate(t)))).toEqual(JSON.parse(JSON.stringify(t)));
    }
  });
});
