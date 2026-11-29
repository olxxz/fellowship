import { beforeAll, describe, expect, it } from "vitest";
import { as, createTestDb, createUser, type Db } from "./harness";

const one = async <T>(db: Db, sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows[0]!;

describe("chamar o grupo e próxima sessão", () => {
  let db: Db;
  let ana: string;
  let bruno: string;
  let campaign: string;
  let space: string;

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

  it("só o mestre marca e chama; abrir a sessão encerra a chamada", async () => {
    await expect(as(db, bruno, () => db.query("select public.call_session($1)", [campaign]))).rejects.toThrow(/Só o mestre/);
    await as(db, ana, () => db.query("select public.set_next_session($1, now() + interval '2 hours')", [campaign]));
    await as(db, ana, () => db.query("select public.call_session($1)", [campaign]));
    expect(await one(db, "select calling_at is not null as c, next_session_at is not null as n from public.campaigns where id = $1", [campaign])).toEqual({ c: true, n: true });
    await as(db, ana, () => db.query("select public.start_session($1)", [campaign]));
    expect(await one(db, "select calling_at is null as c, next_session_at is null as n from public.campaigns where id = $1", [campaign])).toEqual({ c: true, n: true });
    await expect(as(db, ana, () => db.query("select public.call_session($1)", [campaign]))).rejects.toThrow(/já está aberta/);
    await expect(as(db, ana, () => db.query("select public.set_next_session($1, now() - interval '3 days')", [campaign]))).rejects.toThrow(/futuro/);
  });

  it("símbolo do Cenário", async () => {
    await as(db, ana, () => db.query("update public.spaces set icon_symbol = 'heart' where id = $1", [space]));
    expect(await one(db, "select icon_symbol from public.spaces where id = $1", [space])).toEqual({ icon_symbol: "heart" });
    await expect(as(db, ana, () => db.query("update public.spaces set icon_symbol = 'x y' where id = $1", [space]))).rejects.toThrow();
  });
});
