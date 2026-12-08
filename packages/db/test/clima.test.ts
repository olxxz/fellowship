import { beforeAll, describe, expect, it } from "vitest";
import { as, createTestDb, createUser, type Db } from "./harness";

const one = async <T>(db: Db, sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows[0]!;

describe("clima da cena (Palco)", () => {
  let db: Db;
  let ana: string; // mestre
  let bruno: string; // jogador
  let campaign: string;

  beforeAll(async () => {
    db = await createTestDb();
    ana = await createUser(db, "Ana");
    bruno = await createUser(db, "Bruno");
    const space = await as(db, ana, async () => (await one<{ id: string }>(db, "select public.create_space('Vel') as id")).id);
    const code = await as(db, ana, async () => (await one<{ c: string }>(db, "select public.create_invite($1) as c", [space])).c);
    await as(db, bruno, () => db.query("select public.accept_invite($1)", [code]));
    campaign = await as(db, ana, async () => (await one<{ id: string }>(db, "select public.create_campaign($1, 'A Maldição') as id", [space])).id);
    await as(db, ana, () => db.query("select public.set_campaign_member($1, $2, 'jogador')", [campaign, bruno]));
  });

  const weather = () => as(db, bruno, async () => (await one<{ w: string }>(db, "select scene_weather as w from public.campaigns where id = $1", [campaign])).w);

  it("começa sem clima; o mestre muda e o jogador vê", async () => {
    expect(await weather()).toBe("nenhum");
    await as(db, ana, () => db.query("select public.set_scene_weather($1, 'chuva')", [campaign]));
    expect(await weather()).toBe("chuva");
  });

  it("só o mestre muda, e só para um clima da lista", async () => {
    await expect(as(db, bruno, () => db.query("select public.set_scene_weather($1, 'neve')", [campaign]))).rejects.toThrow(/Só o mestre/);
    await expect(as(db, ana, () => db.query("select public.set_scene_weather($1, 'granizo')", [campaign]))).rejects.toThrow(/Clima inválido/);
    await expect(as(db, ana, () => db.query("select public.set_scene_weather($1, null)", [campaign]))).rejects.toThrow(/Clima inválido/);
    expect(await weather()).toBe("chuva");
  });
});
