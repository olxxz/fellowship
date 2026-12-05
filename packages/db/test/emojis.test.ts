import { beforeAll, describe, expect, it } from "vitest";
import { as, createTestDb, createUser, type Db } from "./harness";

const one = async <T>(db: Db, sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows[0]!;
const all = async <T>(db: Db, sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows;

describe("emojis próprios do Cenário", () => {
  let db: Db;
  let ana: string; // dona
  let bruno: string; // membro
  let carla: string; // de fora
  let space: string;
  const url = (s: string, f = "a.webp") => `https://x.supabase.co/storage/v1/object/public/cenarios/${s}/emojis/${f}`;

  beforeAll(async () => {
    db = await createTestDb();
    ana = await createUser(db, "Ana");
    bruno = await createUser(db, "Bruno");
    carla = await createUser(db, "Carla");
    space = await as(db, ana, async () => (await one<{ id: string }>(db, "select public.create_space('Vel') as id")).id);
    const code = await as(db, ana, async () => (await one<{ c: string }>(db, "select public.create_invite($1) as c", [space])).c);
    await as(db, bruno, () => db.query("select public.accept_invite($1)", [code]));
  });

  it("quem gerencia o tema põe; o nome fica minúsculo; membros veem; de fora, não", async () => {
    await as(db, ana, () => db.query("select public.add_space_emoji($1, ' Dado_Critico ', $2)", [space, url(space)]));
    expect(await as(db, bruno, () => all(db, "select name from public.space_emojis"))).toEqual([{ name: "dado_critico" }]);
    expect(await as(db, carla, () => all(db, "select name from public.space_emojis"))).toHaveLength(0);
    await expect(as(db, bruno, () => db.query("select public.add_space_emoji($1, 'meu', $2)", [space, url(space)]))).rejects.toThrow(/gerencia o tema/);
    await expect(as(db, bruno, () => db.query("insert into public.space_emojis (space_id, name, url) values ($1, 'x_x', $2)", [space, url(space)]))).rejects.toThrow(/permission denied/);
  });

  it("nome, imagem do próprio Cenário, repetido e limite", async () => {
    await expect(as(db, ana, () => db.query("select public.add_space_emoji($1, 'ação', $2)", [space, url(space)]))).rejects.toThrow(/sem acento/);
    await expect(as(db, ana, () => db.query("select public.add_space_emoji($1, 'x', $2)", [space, url(space)]))).rejects.toThrow(/2 a 32/);
    await expect(as(db, ana, () => db.query("select public.add_space_emoji($1, 'fora', 'https://evil.example/a.png')", [space]))).rejects.toThrow(/enviada pelo app/);
    await expect(as(db, ana, () => db.query("select public.add_space_emoji($1, 'outro', $2)", [space, url("00000000-0000-0000-0000-000000000000")]))).rejects.toThrow(/enviada pelo app/);
    await expect(as(db, ana, () => db.query("select public.add_space_emoji($1, 'dado_critico', $2)", [space, url(space, "b.webp")]))).rejects.toThrow(/Já existe/);
    await db.query("insert into public.space_emojis (space_id, name, url) select $1, 'e' || g, $2 from generate_series(1, 99) g", [space, url(space)]);
    await expect(as(db, ana, () => db.query("select public.add_space_emoji($1, 'cheio', $2)", [space, url(space)]))).rejects.toThrow(/100 emojis/);
  });

  it("quem gerencia o tema apaga; membro comum, não", async () => {
    await as(db, bruno, () => db.query("delete from public.space_emojis where name = 'dado_critico'"));
    expect(await all(db, "select 1 from public.space_emojis where name = 'dado_critico'")).toHaveLength(1);
    await as(db, ana, () => db.query("delete from public.space_emojis where name = 'dado_critico'"));
    expect(await all(db, "select 1 from public.space_emojis where name = 'dado_critico'")).toHaveLength(0);
  });
});
