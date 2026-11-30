import { beforeAll, describe, expect, it } from "vitest";
import { as, createTestDb, createUser, type Db } from "./harness";

const one = async <T>(db: Db, sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows[0]!;
const all = async <T>(db: Db, sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows;
const save = (space: string | null, pack: string | null, name: string, kind = "item", revealed = false) =>
  `select public.save_compendium_entry(null, ${space ? `'${space}'` : "null"}, ${pack ? `'${pack}'` : "null"}, '${kind}', '${name}', '', '', null, null, null, null, '{}'::jsonb, '{}', ${revealed}) as id`;

describe("compêndio e pacotes", () => {
  let db: Db;
  let ana: string; // dona
  let bruno: string; // jogador
  let space: string;
  let campaign: string;

  beforeAll(async () => {
    db = await createTestDb();
    ana = await createUser(db, "Ana");
    bruno = await createUser(db, "Bruno");
    space = await as(db, ana, async () => (await one<{ id: string }>(db, "select public.create_space('Vel') as id")).id);
    const code = await as(db, ana, async () => (await one<{ c: string }>(db, "select public.create_invite($1) as c", [space])).c);
    await as(db, bruno, () => db.query("select public.accept_invite($1)", [code]));
    campaign = await as(db, ana, async () => (await one<{ id: string }>(db, "select public.create_campaign($1, 'A Maldição') as id", [space])).id);
    await as(db, ana, () => db.query("select public.set_campaign_member($1, $2, 'jogador')", [campaign, bruno]));
  });

  it("números únicos no Cenário, para entradas e personagens", async () => {
    await as(db, ana, () => db.query(save(space, null, "Lobo", "criatura")));
    await as(db, bruno, () => db.query("insert into public.characters (campaign_id, owner_id, name) values ($1, $2, 'Bjørn')", [campaign, bruno]));
    await as(db, ana, () => db.query(save(space, null, "Espada longa", "arma", true)));
    expect(await all(db, "select name, number from public.compendium_entries where space_id is not null order by number")).toEqual([{ name: "Lobo", number: 1 }, { name: "Espada longa", number: 3 }]);
    expect(await one(db, "select number from public.characters where name = 'Bjørn'")).toEqual({ number: 2 });
  });

  it("jogador vê só as reveladas e não edita", async () => {
    expect(await as(db, bruno, () => all(db, "select name from public.compendium_entries where space_id is not null"))).toEqual([{ name: "Espada longa" }]);
    await expect(as(db, bruno, () => db.query(save(space, null, "Trapaça")))).rejects.toThrow(/não cuida/);
  });

  it("pacotes: oficiais só leitura; duplicar e importar", async () => {
    const official = (await one<{ id: string }>(db, "insert into public.packs (owner_id, name, is_public) values (null, 'Armas', true) returning id")).id;
    await db.query("insert into public.compendium_entries (pack_id, number, kind, name, revealed) values ($1, 1, 'arma', 'Machado', true), ($1, 2, 'arma', 'Arco', true)", [official]);
    await expect(as(db, ana, () => db.query(save(null, official, "Lança", "arma")))).rejects.toThrow(/Só o dono/);
    const mine = await as(db, ana, async () => (await one<{ id: string }>(db, "select public.duplicate_pack($1) as id", [official])).id);
    await as(db, ana, () => db.query(save(null, mine, "Lança", "arma")));
    expect(await as(db, ana, () => all(db, "select name, number from public.compendium_entries where pack_id = $1 order by number", [mine]))).toEqual([
      { name: "Machado", number: 1 },
      { name: "Arco", number: 2 },
      { name: "Lança", number: 3 },
    ]);
    expect((await as(db, ana, () => one<{ n: number }>(db, "select public.import_pack($1, $2) as n", [mine, space]))).n).toBe(3);
    expect(await as(db, ana, () => all(db, "select number from public.compendium_entries where space_id = $1 order by number", [space]))).toHaveLength(5);
    // Pacote privado de outra pessoa: invisível.
    expect(await as(db, bruno, () => all(db, "select id from public.packs where id = $1", [mine]))).toHaveLength(0);
  });
});
