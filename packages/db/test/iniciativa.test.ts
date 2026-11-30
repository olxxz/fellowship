import { beforeAll, describe, expect, it } from "vitest";
import { as, createTestDb, createUser, type Db } from "./harness";

const one = async <T>(db: Db, sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows[0]!;
const all = async <T>(db: Db, sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows;

describe("iniciativa e turnos", () => {
  let db: Db;
  let ana: string;
  let bruno: string;
  let campaign: string;
  let scene: string;
  let combat: string;

  beforeAll(async () => {
    db = await createTestDb();
    ana = await createUser(db, "Ana");
    bruno = await createUser(db, "Bruno");
    const space = await as(db, ana, async () => (await one<{ id: string }>(db, "select public.create_space('Vel') as id")).id);
    const code = await as(db, ana, async () => (await one<{ c: string }>(db, "select public.create_invite($1) as c", [space])).c);
    await as(db, bruno, () => db.query("select public.accept_invite($1)", [code]));
    campaign = await as(db, ana, async () => (await one<{ id: string }>(db, "select public.create_campaign($1, 'A Maldição') as id", [space])).id);
    await as(db, ana, () => db.query("select public.set_campaign_member($1, $2, 'jogador')", [campaign, bruno]));
    await as(db, bruno, () => db.query("insert into public.characters (campaign_id, owner_id, name) values ($1, $2, 'Bjørn')", [campaign, bruno]));
    scene = await as(db, ana, async () => (await one<{ id: string }>(db, "select public.create_map_scene($1, 'Ponte', null) as id", [campaign])).id);
    await as(db, ana, () => db.query("select public.show_map_scene($1, $2)", [campaign, scene]));
    await as(db, ana, () => db.query("select public.add_character_tokens($1)", [scene]));
    await as(db, ana, () => db.query("select public.add_map_token($1, 'Lobo', '#aa0000', null, 'ficha', 1, 0.5, 0.5, true)", [scene]));
  });

  it("começa com as fichas da cena; lobo escondido não aparece para o jogador", async () => {
    await expect(as(db, bruno, () => db.query("select public.start_combat($1, $2)", [campaign, scene]))).rejects.toThrow(/Só o mestre/);
    combat = await as(db, ana, async () => (await one<{ id: string }>(db, "select public.start_combat($1, $2) as id", [campaign, scene])).id);
    expect(await as(db, ana, () => all(db, "select label from public.combatants order by label"))).toEqual([{ label: "Bjørn" }, { label: "Lobo" }]);
    expect(await as(db, bruno, () => all(db, "select label from public.combatants"))).toEqual([{ label: "Bjørn" }]);
    // De novo: não duplica.
    await as(db, ana, () => db.query("select public.start_combat($1, $2)", [campaign, scene]));
    expect(await as(db, ana, () => all(db, "select id from public.combatants"))).toHaveLength(2);
  });

  it("jogador põe a própria iniciativa; turnos e rodadas avançam", async () => {
    const bjorn = (await one<{ id: string }>(db, "select id from public.combatants where label = 'Bjørn'")).id;
    const lobo = (await one<{ id: string }>(db, "select id from public.combatants where label = 'Lobo'")).id;
    await as(db, bruno, () => db.query("select public.set_initiative($1, 17)", [bjorn]));
    await expect(as(db, bruno, () => db.query("select public.set_initiative($1, 20)", [lobo]))).rejects.toThrow(/só põe/);
    await as(db, ana, () => db.query("select public.advance_turn($1)", [combat]));
    await as(db, ana, () => db.query("select public.advance_turn($1)", [combat]));
    expect(await one(db, "select round, turn from public.combats where id = $1", [combat])).toEqual({ round: 2, turn: 0 });
    await as(db, ana, () => db.query("select public.advance_turn($1, -1)", [combat]));
    expect(await one(db, "select round, turn from public.combats where id = $1", [combat])).toEqual({ round: 1, turn: 1 });
    await as(db, ana, () => db.query("select public.end_combat($1)", [combat]));
    expect(await all(db, "select id from public.combatants")).toHaveLength(0);
  });
});
