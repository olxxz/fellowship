import { beforeAll, describe, expect, it } from "vitest";
import { as, createTestDb, createUser, type Db } from "./harness";

const one = async <T>(db: Db, sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows[0]!;
const all = async <T>(db: Db, sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows;

describe("mapa, fase 2: desenhos, névoa, vida e condições", () => {
  let db: Db;
  let ana: string; // mestre
  let bruno: string; // jogador
  let edu: string; // espectador
  let campaign: string;
  let scene: string;
  let prep: string;
  let bjorn: string;

  beforeAll(async () => {
    db = await createTestDb();
    ana = await createUser(db, "Ana");
    bruno = await createUser(db, "Bruno");
    edu = await createUser(db, "Edu");
    const space = await as(db, ana, async () => (await one<{ id: string }>(db, "select public.create_space('Vel') as id")).id);
    const code = await as(db, ana, async () => (await one<{ c: string }>(db, "select public.create_invite($1) as c", [space])).c);
    for (const u of [bruno, edu]) await as(db, u, () => db.query("select public.accept_invite($1)", [code]));
    campaign = await as(db, ana, async () => (await one<{ id: string }>(db, "select public.create_campaign($1, 'A Maldição') as id", [space])).id);
    await as(db, ana, () => db.query("select public.set_campaign_member($1, $2, 'jogador')", [campaign, bruno]));
    await as(db, ana, () => db.query("select public.set_campaign_member($1, $2, 'espectador')", [campaign, edu]));
    bjorn = await as(db, bruno, async () => (await one<{ id: string }>(db, "insert into public.characters (campaign_id, owner_id, name) values ($1, $2, 'Bjørn') returning id", [campaign, bruno])).id);
    scene = await as(db, ana, async () => (await one<{ id: string }>(db, "select public.create_map_scene($1, 'Castelo', null) as id", [campaign])).id);
    prep = await as(db, ana, async () => (await one<{ id: string }>(db, "select public.create_map_scene($1, 'Cripta', null) as id", [campaign])).id);
    await as(db, ana, () => db.query("select public.show_map_scene($1, $2)", [campaign, scene]));
  });

  const draw = (u: string, sc: string, kind: string, points: unknown, mestre = false) =>
    as(db, u, async () => (await one<{ id: string }>(db, "select public.add_map_drawing($1, $2, $3::jsonb, '#ff0000', 0.1, $4) as id", [sc, kind, JSON.stringify(points), mestre])).id);

  it("desenhos: jogador na cena mostrada; espectador não; pontos conferidos e arredondados", async () => {
    const id = await draw(bruno, scene, "traco", [
      [1.23456, 2],
      [3, 4],
    ]);
    expect(await one(db, "select points, author_id = $2 as mine from public.map_drawings where id = $1", [id, bruno])).toEqual({
      points: [
        [1.235, 2],
        [3, 4],
      ],
      mine: true,
    });
    await expect(draw(bruno, prep, "traco", [[0, 0]])).rejects.toThrow(/cena mostrada/);
    await expect(draw(edu, scene, "traco", [[0, 0]])).rejects.toThrow(/Só quem joga/);
    await expect(draw(bruno, scene, "circulo", [[0, 0]])).rejects.toThrow(/origem e ponta/);
    await expect(draw(bruno, scene, "traco", [[0, "x"]])).rejects.toThrow(/Pontos inválidos/);
    await expect(draw(bruno, scene, "traco", [[0, 200000]])).rejects.toThrow(/fora do mapa/);
    await expect(draw(bruno, scene, "estrela", [[0, 0]])).rejects.toThrow(/inválido/);
    // Mestre desenha na cena preparada; a anotação "só o mestre" não chega ao jogador.
    await draw(ana, prep, "quadrado", [
      [0, 0],
      [2, 2],
    ]);
    const secret = await draw(ana, scene, "circulo", [
      [5, 5],
      [7, 5],
    ], true);
    // Jogador pedindo "mestre" não ganha.
    const fake = await draw(bruno, scene, "linha", [
      [0, 0],
      [3, 0],
    ], true);
    expect(await one(db, "select mestre from public.map_drawings where id = $1", [fake])).toEqual({ mestre: false });
    const seen = await as(db, bruno, () => all<{ id: string }>(db, "select id from public.map_drawings"));
    expect(seen.map((r) => r.id).sort()).toEqual([id, fake].sort());
    expect(seen.map((r) => r.id)).not.toContain(secret);
    expect(await as(db, ana, () => all(db, "select id from public.map_drawings"))).toHaveLength(4);
  });

  it("borracha: cada um apaga os seus; o mestre, qualquer um; limpar a cena", async () => {
    const mine = await draw(bruno, scene, "traco", [[1, 1]]);
    const hers = await draw(ana, scene, "traco", [[2, 2]]);
    expect(await as(db, bruno, () => one(db, "select public.remove_map_drawings($1::uuid[]) as n", [[mine, hers]]))).toEqual({ n: 1 });
    expect(await one(db, "select count(*)::int as n from public.map_drawings where id = $1", [hers])).toEqual({ n: 1 });
    expect(await as(db, ana, () => one(db, "select public.remove_map_drawings($1::uuid[]) as n", [[hers]]))).toEqual({ n: 1 });
    await expect(as(db, bruno, () => db.query("select public.clear_map_drawings($1, true)", [scene]))).rejects.toThrow(/Só o mestre/);
    const before = await one<{ n: number }>(db, "select count(*)::int as n from public.map_drawings where scene_id = $1", [scene]);
    const mineLeft = await one<{ n: number }>(db, "select count(*)::int as n from public.map_drawings where scene_id = $1 and author_id = $2", [scene, bruno]);
    expect(await as(db, bruno, () => one(db, "select public.clear_map_drawings($1) as n", [scene]))).toEqual({ n: mineLeft.n });
    expect(await as(db, ana, () => one(db, "select public.clear_map_drawings($1, true) as n", [scene]))).toEqual({ n: before.n - mineLeft.n });
  });

  it("névoa: só o mestre; jogador vê a da cena mostrada; tudo zera; desfazer", async () => {
    await expect(as(db, bruno, () => db.query("select public.add_fog($1, 'revelar', 'retangulo', '[[0,0],[2,2]]'::jsonb)", [scene]))).rejects.toThrow(/Só o mestre/);
    await expect(as(db, bruno, () => db.query("select public.set_scene_fog($1, true)", [scene]))).rejects.toThrow(/Só o mestre/);
    await as(db, ana, () => db.query("select public.set_scene_fog($1, true)", [scene]));
    await as(db, ana, () => db.query("select public.add_fog($1, 'revelar', 'retangulo', '[[0,0],[4,4]]'::jsonb)", [scene]));
    await as(db, ana, () => db.query("select public.add_fog($1, 'esconder', 'pincel', '[[1,1],[2,2]]'::jsonb, 0.5)", [scene]));
    await as(db, ana, () => db.query("select public.add_fog($1, 'revelar', 'retangulo', '[[9,9],[10,10]]'::jsonb)", [prep]));
    await expect(as(db, ana, () => db.query("select public.add_fog($1, 'revelar', 'pincel', '[[1,1]]'::jsonb, 0)", [scene]))).rejects.toThrow(/tamanho/);
    expect(await as(db, bruno, () => all(db, "select mode, shape from public.map_fog order by id"))).toEqual([
      { mode: "revelar", shape: "retangulo" },
      { mode: "esconder", shape: "pincel" },
    ]);
    await as(db, ana, () => db.query("select public.undo_fog($1)", [scene]));
    expect(await as(db, bruno, () => all(db, "select shape from public.map_fog"))).toEqual([{ shape: "retangulo" }]);
    await as(db, ana, () => db.query("select public.add_fog($1, 'esconder', 'tudo', null)", [scene]));
    expect(await as(db, ana, () => all(db, "select mode, shape from public.map_fog where scene_id = $1", [scene]))).toEqual([{ mode: "esconder", shape: "tudo" }]);
    expect(await as(db, bruno, () => one(db, "select fog from public.map_scenes where id = $1", [scene]))).toEqual({ fog: true });
  });

  it("medida da cena: só o mestre; valores conferidos", async () => {
    await expect(as(db, bruno, () => db.query("select public.set_scene_measure($1, 5, 'ft', 'alternada')", [scene]))).rejects.toThrow(/Só o mestre/);
    await expect(as(db, ana, () => db.query("select public.set_scene_measure($1, 0, 'ft', 'alternada')", [scene]))).rejects.toThrow(/maior que zero/);
    await expect(as(db, ana, () => db.query("select public.set_scene_measure($1, 5, 'ft', 'torta')", [scene]))).rejects.toThrow(/Diagonal/);
    await as(db, ana, () => db.query("select public.set_scene_measure($1, 5, ' ft ', 'alternada')", [scene]));
    expect(await one(db, "select square_size, square_unit, diagonal from public.map_scenes where id = $1", [scene])).toEqual({ square_size: 5, square_unit: "ft", diagonal: "alternada" });
  });

  it("vida: avulso some para jogadores por padrão; estado e barra escondem os números", async () => {
    const lobo = await as(db, ana, async () => (await one<{ id: string }>(db, "select public.add_map_token($1, 'Lobo', '#aa0000', null, 'ficha', 1, 1.5, 1.5, false) as id", [scene])).id);
    await as(db, ana, () => db.query("select public.set_token_notes($1, 'morde', 7, 10)", [lobo]));
    const vida = async () => (await as(db, bruno, () => one<{ vida: unknown }>(db, "select vida from public.map_tokens where id = $1", [lobo]))).vida;
    expect(await vida()).toBeNull();
    await expect(as(db, bruno, () => db.query("select public.set_token_vida_visivel($1, 'numeros')", [lobo]))).rejects.toThrow(/Só o mestre/);
    await as(db, ana, () => db.query("select public.set_token_vida_visivel($1, 'estado')", [lobo]));
    expect(await vida()).toEqual({ estado: 1 });
    await as(db, ana, () => db.query("select public.set_token_hp($1, 3)", [lobo]));
    expect(await vida()).toEqual({ estado: 2 });
    await as(db, ana, () => db.query("select public.set_token_hp($1, 0)", [lobo]));
    expect(await vida()).toEqual({ estado: 3 });
    await as(db, ana, () => db.query("select public.set_token_vida_visivel($1, 'barra')", [lobo]));
    expect(await vida()).toEqual({ pct: 0 });
    await as(db, ana, () => db.query("select public.set_token_notes($1, 'morde', 10, 10)", [lobo]));
    expect(await vida()).toEqual({ pct: 100 });
    await as(db, ana, () => db.query("select public.set_token_vida_visivel($1, 'numeros')", [lobo]));
    expect(await vida()).toEqual({ pct: 100, atual: 10, max: 10 });
  });

  it("vida do personagem: vem da ficha, espelha nas notas e nos tokens; o mestre não sobrescreve pelas notas", async () => {
    const tok = await as(db, ana, async () => (await one<{ id: string }>(db, "select public.place_my_token($1) as id", [bjorn])).id);
    expect(await as(db, bruno, () => one(db, "select vida from public.map_tokens where id = $1", [tok]))).toEqual({ vida: null });
    await as(db, bruno, () => db.query("update public.characters set vida_atual = 12, vida_max = 20 where id = $1", [bjorn]));
    // Personagem de jogador: números por padrão.
    expect(await as(db, bruno, () => one(db, "select vida from public.map_tokens where id = $1", [tok]))).toEqual({ vida: { pct: 60, atual: 12, max: 20 } });
    expect(await as(db, ana, () => one(db, "select hp, hp_max from public.map_token_notes where token_id = $1", [tok]))).toEqual({ hp: 12, hp_max: 20 });
    await as(db, ana, () => db.query("select public.set_token_notes($1, 'anda mancando', 1, 1)", [tok]));
    expect(await as(db, ana, () => one(db, "select notes, hp, hp_max from public.map_token_notes where token_id = $1", [tok]))).toEqual({ notes: "anda mancando", hp: 12, hp_max: 20 });
    await expect(as(db, ana, () => db.query("select public.set_token_hp($1, 3)", [tok]))).rejects.toThrow(/vem da ficha/);
    // Token novo (outra cena) já nasce com a vida.
    const other = await as(db, ana, async () => (await one<{ id: string }>(db, "select public.add_character_token($1, $2, 0, 0) as id", [prep, bjorn])).id);
    expect(await as(db, ana, () => one(db, "select vida from public.map_tokens where id = $1", [other]))).toEqual({ vida: { pct: 60, atual: 12, max: 20 } });
  });

  it("condições: do personagem valem em todos os tokens dele; do avulso, só o mestre", async () => {
    await expect(as(db, edu, () => db.query("select public.set_character_conditions($1, '{caido}')", [bjorn]))).rejects.toThrow(/Só o dono/);
    expect(await as(db, bruno, () => one(db, "select public.set_character_conditions($1, $2::text[]) as c", [bjorn, ["Envenenado", "caido", "caido", "não vale!", ""]]))).toEqual({ c: ["caido", "envenenado"] });
    const tokens = await as(db, ana, () => all<{ condicoes: string[] }>(db, "select condicoes from public.map_tokens where character_id = $1", [bjorn]));
    expect(tokens.length).toBe(2);
    expect(tokens.every((t) => t.condicoes.join() === "caido,envenenado")).toBe(true);
    const tok = (await one<{ id: string }>(db, "select id from public.map_tokens where character_id = $1 and scene_id = $2", [bjorn, scene])).id;
    await as(db, bruno, () => db.query("select public.set_token_conditions($1, '{atordoado}')", [tok]));
    expect(await one(db, "select condicoes from public.characters where id = $1", [bjorn])).toEqual({ condicoes: ["atordoado"] });
    const lobo = (await one<{ id: string }>(db, "select id from public.map_tokens where label = 'Lobo'")).id;
    await expect(as(db, bruno, () => db.query("select public.set_token_conditions($1, '{caido}')", [lobo]))).rejects.toThrow(/Só o mestre/);
    await as(db, ana, () => db.query("select public.set_token_conditions($1, '{caido}')", [lobo]));
    expect(await as(db, bruno, () => one(db, "select condicoes from public.map_tokens where id = $1", [lobo]))).toEqual({ condicoes: ["caido"] });
    // Novo token do personagem nasce com as condições dele.
    const old = (await one<{ id: string }>(db, "select id from public.map_tokens where character_id = $1 and scene_id = $2", [bjorn, prep])).id;
    await as(db, ana, () => db.query("select public.remove_map_token($1)", [old]));
    const again = await as(db, ana, async () => (await one<{ id: string }>(db, "select public.add_character_token($1, $2, 0, 0) as id", [prep, bjorn])).id);
    expect(await one(db, "select condicoes from public.map_tokens where id = $1", [again])).toEqual({ condicoes: ["atordoado"] });
  });
});
