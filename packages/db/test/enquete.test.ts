import { beforeAll, describe, expect, it } from "vitest";
import { as, createTestDb, createUser, type Db } from "./harness";

const one = async <T>(db: Db, sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows[0]!;
const all = async <T>(db: Db, sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows;

describe("enquete de data da próxima sessão", () => {
  let db: Db;
  let ana: string; // dona e mestre
  let bruno: string; // jogador
  let carla: string; // no Cenário, fora da campanha
  let campaign: string;
  const day = (n: number) => new Date(Date.now() + n * 86400_000).toISOString();

  beforeAll(async () => {
    db = await createTestDb();
    ana = await createUser(db, "Ana");
    bruno = await createUser(db, "Bruno");
    carla = await createUser(db, "Carla");
    const space = await as(db, ana, async () => (await one<{ id: string }>(db, "select public.create_space('Vel') as id")).id);
    const code = await as(db, ana, async () => (await one<{ c: string }>(db, "select public.create_invite($1) as c", [space])).c);
    await as(db, bruno, () => db.query("select public.accept_invite($1)", [code]));
    await as(db, carla, () => db.query("select public.accept_invite($1)", [code]));
    campaign = await as(db, ana, async () => (await one<{ id: string }>(db, "select public.create_campaign($1, 'A Maldição') as id", [space])).id);
    await as(db, ana, () => db.query("select public.set_campaign_member($1, $2, 'jogador')", [campaign, bruno]));
  });

  it("o mestre abre; repetidos viram um; só quem está na campanha vê", async () => {
    await expect(as(db, bruno, () => db.query("select public.create_session_poll($1, $2::timestamptz[])", [campaign, [day(2)]]))).rejects.toThrow(/Só o mestre/);
    await expect(as(db, ana, () => db.query("select public.create_session_poll($1, '{}'::timestamptz[])", [campaign]))).rejects.toThrow(/1 a 8/);
    await expect(as(db, ana, () => db.query("select public.create_session_poll($1, $2::timestamptz[])", [campaign, [day(-2)]]))).rejects.toThrow(/agora até/);
    await expect(
      as(db, ana, () => db.query("select public.create_session_poll($1, $2::timestamptz[])", [campaign, Array.from({ length: 9 }, (_, i) => day(i + 1))])),
    ).rejects.toThrow(/1 a 8/);
    await as(db, ana, () => db.query("select public.create_session_poll($1, $2::timestamptz[], 'sexta ou sábado?')", [campaign, [day(3), day(2), day(2)]]));
    expect(await as(db, bruno, () => all(db, "select 1 from public.session_poll_options"))).toHaveLength(2);
    expect(await as(db, carla, () => all(db, "select 1 from public.session_polls"))).toHaveLength(0);
    expect(await as(db, carla, () => all(db, "select 1 from public.session_poll_options"))).toHaveLength(0);
  });

  it("responder: sim, talvez ou não; trocar; tirar; quem está fora não responde; ninguém escreve direto", async () => {
    const [first, second] = (await all<{ id: string }>(db, "select id from public.session_poll_options order by starts_at")).map((r) => r.id);
    await as(db, bruno, () => db.query("select public.vote_session_poll($1, 'talvez')", [first]));
    await as(db, bruno, () => db.query("select public.vote_session_poll($1, 'sim')", [first]));
    await as(db, bruno, () => db.query("select public.vote_session_poll($1, 'nao')", [second]));
    await as(db, ana, () => db.query("select public.vote_session_poll($1, 'sim')", [first]));
    expect(await as(db, ana, () => all(db, "select user_id, answer from public.session_poll_votes where option_id = $1 order by answer, user_id", [first]))).toHaveLength(2);
    await as(db, bruno, () => db.query("select public.vote_session_poll($1, null)", [second]));
    expect(await all(db, "select 1 from public.session_poll_votes where option_id = $1", [second])).toHaveLength(0);
    await expect(as(db, bruno, () => db.query("select public.vote_session_poll($1, 'quem sabe')", [first]))).rejects.toThrow(/sim, talvez ou não/);
    await expect(as(db, carla, () => db.query("select public.vote_session_poll($1, 'sim')", [first]))).rejects.toThrow(/Só quem está na campanha/);
    await expect(
      as(db, bruno, () => db.query("insert into public.session_poll_votes (option_id, campaign_id, user_id, answer) values ($1, $2, $3, 'sim')", [second, campaign, bruno])),
    ).rejects.toThrow(/permission denied/);
  });

  it("o mestre escolhe: vira a próxima sessão e a enquete fecha (ninguém mais responde)", async () => {
    const poll = (await one<{ id: string }>(db, "select id from public.session_polls where closed_at is null")).id;
    const first = await one<{ id: string; starts_at: string }>(db, "select id, starts_at from public.session_poll_options order by starts_at limit 1");
    await expect(as(db, bruno, () => db.query("select public.close_session_poll($1, $2)", [poll, first.id]))).rejects.toThrow(/Só o mestre/);
    await as(db, ana, () => db.query("select public.close_session_poll($1, $2)", [poll, first.id]));
    const c = await one<{ next: string }>(db, "select next_session_at as next from public.campaigns where id = $1", [campaign]);
    expect(new Date(c.next).getTime()).toBe(new Date(first.starts_at).getTime());
    await expect(as(db, bruno, () => db.query("select public.vote_session_poll($1, 'sim')", [first.id]))).rejects.toThrow(/já fechou/);
    await expect(as(db, ana, () => db.query("select public.close_session_poll($1, null)", [poll]))).rejects.toThrow(/já fechou/);
  });

  it("uma enquete aberta por vez: abrir outra fecha a anterior; opção de outra enquete não vale", async () => {
    await as(db, ana, () => db.query("select public.create_session_poll($1, $2::timestamptz[])", [campaign, [day(5)]]));
    const old = (await one<{ id: string }>(db, "select id from public.session_polls where closed_at is null")).id;
    await as(db, ana, () => db.query("select public.create_session_poll($1, $2::timestamptz[])", [campaign, [day(6)]]));
    expect(await all(db, "select 1 from public.session_polls where closed_at is null")).toHaveLength(1);
    const current = (await one<{ id: string }>(db, "select id from public.session_polls where closed_at is null")).id;
    const foreign = (await one<{ id: string }>(db, "select id from public.session_poll_options where poll_id = $1", [old])).id;
    await expect(as(db, ana, () => db.query("select public.close_session_poll($1, $2)", [current, foreign]))).rejects.toThrow(/não é desta enquete/);
    // Fechar sem escolher não mexe na próxima sessão.
    const before = await one<{ next: string }>(db, "select next_session_at as next from public.campaigns where id = $1", [campaign]);
    await as(db, ana, () => db.query("select public.close_session_poll($1, null)", [current]));
    expect(await one(db, "select next_session_at as next from public.campaigns where id = $1", [campaign])).toEqual(before);
  });
});
