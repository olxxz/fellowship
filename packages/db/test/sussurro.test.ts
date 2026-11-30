import { beforeAll, describe, expect, it } from "vitest";
import { as, createTestDb, createUser, type Db } from "./harness";

const one = async <T>(db: Db, sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows[0]!;
const all = async <T>(db: Db, sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows;

describe("sussurro, handouts e marcadores", () => {
  let db: Db;
  let ana: string; // mestre
  let bruno: string;
  let carla: string;
  let space: string;
  let campaign: string;
  let channel: string;

  beforeAll(async () => {
    db = await createTestDb();
    ana = await createUser(db, "Ana");
    bruno = await createUser(db, "Bruno");
    carla = await createUser(db, "Carla");
    space = await as(db, ana, async () => (await one<{ id: string }>(db, "select public.create_space('Vel') as id")).id);
    const code = await as(db, ana, async () => (await one<{ c: string }>(db, "select public.create_invite($1) as c", [space])).c);
    for (const u of [bruno, carla]) await as(db, u, () => db.query("select public.accept_invite($1)", [code]));
    campaign = await as(db, ana, async () => (await one<{ id: string }>(db, "select public.create_campaign($1, 'A Maldição') as id", [space])).id);
    for (const u of [bruno, carla]) await as(db, ana, () => db.query("select public.set_campaign_member($1, $2, 'jogador')", [campaign, u]));
    channel = (await one<{ id: string }>(db, "select id from public.channels where campaign_id = $1 and kind = 'texto' order by position limit 1", [campaign])).id;
  });

  it("sussurro: só quem mandou e quem recebe veem", async () => {
    await as(db, bruno, () => db.query("insert into public.messages (space_id, channel_id, author_id, content, whisper_to) values ($1, $2, $3, 'segredo', $4)", [space, channel, bruno, ana]));
    expect(await as(db, ana, () => all(db, "select content from public.messages where whisper_to is not null"))).toHaveLength(1);
    expect(await as(db, bruno, () => all(db, "select content from public.messages where whisper_to is not null"))).toHaveLength(1);
    expect(await as(db, carla, () => all(db, "select content from public.messages where whisper_to is not null"))).toHaveLength(0);
  });

  it("handout: o mestre mostra só para quem escolher", async () => {
    await expect(as(db, bruno, () => db.query("select public.share_handout($1, 'Mapa', '', null, null)", [campaign]))).rejects.toThrow(/Só o mestre/);
    await as(db, ana, () => db.query("select public.share_handout($1, 'Carta', 'Leia', null, $2::uuid[])", [campaign, [bruno]]));
    expect(await as(db, bruno, () => all(db, "select title from public.handouts"))).toEqual([{ title: "Carta" }]);
    expect(await as(db, carla, () => all(db, "select title from public.handouts"))).toHaveLength(0);
  });

  it("marcadores: precisa de sessão aberta; início só o mestre", async () => {
    await expect(as(db, bruno, () => db.query("select public.add_marker($1, 'rapido', '')", [campaign]))).rejects.toThrow(/Abra a sessão/);
    await as(db, ana, () => db.query("select public.start_session($1)", [campaign]));
    await as(db, bruno, () => db.query("select public.add_marker($1, 'epico', 'o salto')", [campaign]));
    await expect(as(db, bruno, () => db.query("select public.add_marker($1, 'inicio', '')", [campaign]))).rejects.toThrow(/Só o mestre/);
    await as(db, ana, () => db.query("select public.add_marker($1, 'inicio', '')", [campaign]));
    expect(await as(db, carla, () => all(db, "select kind from public.session_markers order by at"))).toEqual([{ kind: "epico" }, { kind: "inicio" }]);
  });
});
