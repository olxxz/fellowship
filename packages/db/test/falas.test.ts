import { beforeAll, describe, expect, it } from "vitest";
import { as, createTestDb, createUser, type Db } from "./harness";

const one = async <T>(db: Db, sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows[0]!;

describe("falas como personagem e papel do dono", () => {
  let db: Db;
  let ana: string; // dona do Cenário
  let bruno: string;
  let space: string;
  let campaign: string;
  let channel: string;
  let bjorn: string;
  let lobo: string;

  beforeAll(async () => {
    db = await createTestDb();
    ana = await createUser(db, "Ana");
    bruno = await createUser(db, "Bruno");
    space = await as(db, ana, async () => (await one<{ id: string }>(db, "select public.create_space('Vel') as id")).id);
    const code = await as(db, ana, async () => (await one<{ c: string }>(db, "select public.create_invite($1) as c", [space])).c);
    await as(db, bruno, () => db.query("select public.accept_invite($1)", [code]));
    campaign = await as(db, ana, async () => (await one<{ id: string }>(db, "select public.create_campaign($1, 'A Maldição') as id", [space])).id);
    await as(db, ana, () => db.query("select public.set_campaign_member($1, $2, 'jogador')", [campaign, bruno]));
    channel = (await one<{ id: string }>(db, "select id from public.channels where campaign_id = $1 and kind = 'texto' order by position limit 1", [campaign])).id;
    bjorn = await as(db, bruno, async () => (await one<{ id: string }>(db, "insert into public.characters (campaign_id, owner_id, name) values ($1, $2, 'Bjørn') returning id", [campaign, bruno])).id);
    lobo = await as(db, ana, async () => (await one<{ id: string }>(db, "insert into public.characters (campaign_id, owner_id, name, kind) values ($1, null, 'Lobo', 'npc') returning id", [campaign])).id);
  });

  it("jogador fala como o próprio personagem, não como o dos outros; o mestre fala como NPC", async () => {
    const send = (u: string, c: string) => as(db, u, () => db.query("insert into public.messages (space_id, channel_id, author_id, content, character_id) values ($1, $2, $3, 'oi', $4)", [space, channel, u, c]));
    await send(bruno, bjorn);
    await expect(send(bruno, lobo)).rejects.toThrow(/não pode falar como/);
    await send(ana, lobo);
  });

  it("a dona do Cenário vira jogadora e volta a mestre", async () => {
    await as(db, ana, () => db.query("select public.set_my_campaign_role($1, 'jogador')", [campaign]));
    await expect(as(db, ana, () => db.query("select public.start_session($1)", [campaign]))).rejects.toThrow(/Só o mestre/);
    await expect(as(db, bruno, () => db.query("select public.set_my_campaign_role($1, 'mestre')", [campaign]))).rejects.toThrow(/dono do Cenário/);
    await as(db, ana, () => db.query("select public.set_my_campaign_role($1, 'mestre')", [campaign]));
    await as(db, ana, () => db.query("select public.start_session($1)", [campaign]));
  });
});
