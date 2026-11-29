import { beforeAll, describe, expect, it } from "vitest";
import { as, createTestDb, createUser, type Db } from "./harness";

const one = async <T>(db: Db, sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows[0]!;
const all = async <T>(db: Db, sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows;

describe("mapa da Mesa", () => {
  let db: Db;
  let ana: string; // mestre
  let bruno: string; // jogador
  let carla: string; // jogadora
  let campaign: string;

  beforeAll(async () => {
    db = await createTestDb();
    ana = await createUser(db, "Ana");
    bruno = await createUser(db, "Bruno");
    carla = await createUser(db, "Carla");
    const space = await as(db, ana, async () => (await one<{ id: string }>(db, "select public.create_space('Vel') as id")).id);
    const code = await as(db, ana, async () => (await one<{ c: string }>(db, "select public.create_invite($1) as c", [space])).c);
    for (const u of [bruno, carla]) await as(db, u, () => db.query("select public.accept_invite($1)", [code]));
    campaign = await as(db, ana, async () => (await one<{ id: string }>(db, "select public.create_campaign($1, 'A Maldição') as id", [space])).id);
    for (const u of [bruno, carla]) await as(db, ana, () => db.query("select public.set_campaign_member($1, $2, 'jogador')", [campaign, u]));
    for (const [u, n] of [[bruno, "Bjørn"], [carla, "Lia"]] as const) {
      await as(db, u, () => db.query("insert into public.characters (campaign_id, owner_id, name) values ($1, $2, $3)", [campaign, u, n]));
    }
  });

  it("só o mestre põe o mapa e as fichas; uma por personagem", async () => {
    await expect(as(db, bruno, () => db.query("select public.set_campaign_map($1, 'https://x/m.png', 12, true)", [campaign]))).rejects.toThrow(/Só o mestre/);
    await as(db, ana, () => db.query("select public.set_campaign_map($1, 'https://x/m.png', 12, true)", [campaign]));
    expect(await one(db, "select map_url, map_grid, map_on from public.campaigns where id = $1", [campaign])).toEqual({ map_url: "https://x/m.png", map_grid: 12, map_on: true });
    expect((await as(db, ana, () => one<{ n: number }>(db, "select public.add_character_tokens($1) as n", [campaign]))).n).toBe(2);
    expect((await as(db, ana, () => one<{ n: number }>(db, "select public.add_character_tokens($1) as n", [campaign]))).n).toBe(0);
    await expect(as(db, bruno, () => db.query("select public.add_map_token($1, 'Lobo', '#aa0000')", [campaign]))).rejects.toThrow(/Só o mestre/);
    expect(await as(db, bruno, () => all(db, "select label from public.map_tokens"))).toHaveLength(2);
  });

  it("jogador move só a ficha dele; o mestre move qualquer uma", async () => {
    const bjorn = (await one<{ id: string }>(db, "select id from public.map_tokens where label = 'Bjørn'")).id;
    const lia = (await one<{ id: string }>(db, "select id from public.map_tokens where label = 'Lia'")).id;
    await as(db, bruno, () => db.query("select public.move_map_token($1, 0.3, 0.4)", [bjorn]));
    expect(await one(db, "select x, y from public.map_tokens where id = $1", [bjorn])).toMatchObject({ x: expect.closeTo(0.3, 3), y: expect.closeTo(0.4, 3) });
    await expect(as(db, bruno, () => db.query("select public.move_map_token($1, 0.1, 0.1)", [lia]))).rejects.toThrow(/só move as fichas dos seus/);
    await as(db, ana, () => db.query("select public.move_map_token($1, 2, -1)", [lia]));
    expect(await one(db, "select x, y from public.map_tokens where id = $1", [lia])).toEqual({ x: 1, y: 0 });
    // Ninguém escreve direto na tabela.
    await expect(as(db, bruno, () => db.query("update public.map_tokens set x = 0 where id = $1", [lia]))).rejects.toThrow(/permission denied/);
  });
});
