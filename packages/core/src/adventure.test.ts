import { describe, expect, it } from "vitest";
import { choose, startAdventure, validateAdventure, visibleChoices, type Adventure } from "./adventure";

const mini: Adventure = {
  id: "t",
  titulo: "Teste",
  resumo: "",
  autor: "",
  duracao: 1,
  genero: "",
  sigla: "T",
  cor: "#000000",
  inicio: "a",
  derrota: "morte",
  vida: 3,
  stats: [{ key: "forca", nome: "Força", valor: 2 }],
  itens: { chave: "Chave" },
  cenas: {
    a: {
      titulo: "A",
      texto: "",
      efeitos: [{ item: "chave" }],
      escolhas: [
        { texto: "Porta", ir: "b", precisa: { item: "chave" } },
        { texto: "Pular", teste: { stat: "forca", cd: 10, sucesso: "fim", falha: "a", efeitosFalha: [{ vida: -2 }] } },
      ],
    },
    b: { titulo: "B", texto: "", escolhas: [{ texto: "Ir", ir: "fim" }] },
    fim: { titulo: "Fim", texto: "", fim: "vitoria" },
    morte: { titulo: "Morte", texto: "", fim: "derrota" },
  },
};

describe("aventura", () => {
  it("valida uma aventura correta", () => expect(validateAdventure(mini)).toEqual([]));

  it("acha link quebrado, cena inalcançável, beco sem saída e item que ninguém dá", () => {
    const bad: Adventure = {
      ...mini,
      cenas: {
        ...mini.cenas,
        a: {
          titulo: "A",
          texto: "",
          escolhas: [
            { texto: "x", ir: "nada" },
            { texto: "y", ir: "b", precisa: { item: "joia" } },
          ],
        },
        solta: { titulo: "S", texto: "" },
      },
    };
    const errors = validateAdventure(bad).join("\n");
    expect(errors).toMatch(/"nada" não existe/);
    expect(errors).toMatch(/item "joia", que nenhuma cena dá/);
    expect(errors).toMatch(/"solta" não tem saída/);
    expect(errors).toMatch(/"solta" não é alcançável/);
  });

  it("joga: efeitos, condições, teste com dado e derrota ao zerar a vida", () => {
    let s = startAdventure(mini);
    expect(s.itens).toEqual(["chave"]);
    expect(visibleChoices(mini, s).map((c) => c.texto)).toEqual(["Porta", "Pular"]);
    const pular = mini.cenas.a!.escolhas![1]!;
    const r1 = choose(mini, s, pular, 5); // 5 + 2 < 10: falha, perde 2
    expect(r1.check).toMatchObject({ total: 7, ok: false });
    expect(r1.state).toMatchObject({ cena: "a", vida: 1 });
    const r2 = choose(mini, r1.state, pular, 3); // falha de novo: vida -1 → derrota
    expect(r2.state.cena).toBe("morte");
    s = choose(mini, startAdventure(mini), pular, 8).state; // 10: passa
    expect(s.cena).toBe("fim");
  });

  it("dano rolado: tira a vida e devolve os dados para a tela", () => {
    const comDano: Adventure = {
      ...mini,
      cenas: { ...mini.cenas, a: { ...mini.cenas.a!, escolhas: [{ texto: "Pular", teste: { stat: "forca", cd: 30, sucesso: "fim", falha: "b", efeitosFalha: [{ dano: "1d4+1" }] } }] } },
    };
    const r = choose(comDano, startAdventure(comDano), comDano.cenas.a!.escolhas![0]!, 1, () => ({ formula: "1d4 + 1", total: 4, modifier: 1, dice: [{ value: 3, sides: 4 }] }));
    expect(r.danos).toEqual([{ formula: "1d4 + 1", total: 4, dice: [{ value: 3, sides: 4 }] }]);
    expect(r.vida).toBe(-4);
    expect(r.state.cena).toBe("morte");
  });
});

describe("condições compostas", () => {
  const s = { itens: ["tocha"], flags: ["conhece:ilda"], vida: 4 };
  it("avalia todas, alguma, não e vida, aninhadas", async () => {
    const { checkCondition, resolveGoto } = await import("./adventure");
    expect(checkCondition({ todas: [{ item: "tocha" }, { alguma: [{ flag: "medo" }, { conhece: "ilda" }] }] }, s)).toBe(true);
    expect(checkCondition({ nao: { item: "tocha" } }, s)).toBe(false);
    expect(checkCondition({ vida: { max: 5 } }, s)).toBe(true);
    expect(resolveGoto({ se: { item: "badalo" }, entao: "torre", senao: { se: { item: "tocha" }, entao: "acender", senao: "escuro" } }, s)).toBe("acender");
  });
});

describe("capítulos", () => {
  const cap2: Adventure = {
    ...mini,
    id: "c2",
    itens: { chave: "Chave" },
    cenas: {
      a: { titulo: "A", texto: "", escolhas: [{ texto: "Usar o que trouxe", ir: { se: { flag: "diario" }, entao: "fim", senao: "b" } }] },
      b: { titulo: "B", texto: "", fim: "parcial" },
      fim: { titulo: "Fim", texto: "", fim: "vitoria", secreto: true },
    },
  };
  it("começa com os itens e as marcas do capítulo anterior (só itens que o capítulo conhece)", async () => {
    const { startAdventure: start } = await import("./adventure");
    const s = start(cap2, { itens: ["chave", "lanterna"], flags: ["diario"] });
    expect(s.itens).toEqual(["chave"]);
    expect(s.flags).toContain("diario");
  });
  it("o validador aceita marcas que vêm de capítulos anteriores", async () => {
    const { validateAdventure: v } = await import("./adventure");
    expect(v(cap2).some((e) => e.includes("diario"))).toBe(true);
    expect(v(cap2, { externos: { flags: ["diario"] } }).some((e) => e.includes("diario"))).toBe(false);
  });
});
