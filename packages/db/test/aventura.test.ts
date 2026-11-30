import { beforeAll, describe, expect, it } from "vitest";
import { as, createTestDb, createUser, type Db } from "./harness";

const one = async <T>(db: Db, sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows[0]!;
const all = async <T>(db: Db, sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows;

describe("aventura levada para a campanha", () => {
  let db: Db;
  let ana: string;
  let bruno: string;
  let campaign: string;
  let other: string;
  const entries = JSON.stringify([
    { key: "personagem:tome", kind: "personagem", name: "Tomé", summary: "Aprendiz", data: { arte: "o\n|" } },
    { key: "item:badalo", kind: "item", name: "Badalo de bronze", color: "#d4a24c" },
    { key: "local:porao", kind: "local", name: "Porão do navio" },
  ]);

  beforeAll(async () => {
    db = await createTestDb();
    ana = await createUser(db, "Ana");
    bruno = await createUser(db, "Bruno");
    const space = await as(db, ana, async () => (await one<{ id: string }>(db, "select public.create_space('Vel') as id")).id);
    const code = await as(db, ana, async () => (await one<{ c: string }>(db, "select public.create_invite($1) as c", [space])).c);
    await as(db, bruno, () => db.query("select public.accept_invite($1)", [code]));
    campaign = await as(db, ana, async () => (await one<{ id: string }>(db, "select public.create_campaign($1, 'O Sino') as id", [space])).id);
    other = await as(db, ana, async () => (await one<{ id: string }>(db, "select public.create_campaign($1, 'Outra mesa') as id", [space])).id);
  });

  it("quem não é da campanha não passa por funções de mestre (antes, nulo deixava passar)", async () => {
    await expect(as(db, bruno, () => db.query("select public.update_campaign($1, 'X', null, '#d4a24c', 'homebrew', false, null)", [campaign]))).rejects.toThrow(/Só o mestre/);
    expect(await one(db, "select private.is_campaign_master($1, $2) as m", [campaign, bruno])).toEqual({ m: false });
  });

  it("só o mestre importa; entradas escondidas, ligadas à campanha, com a arte", async () => {
    await expect(as(db, bruno, () => db.query("select public.import_adventure($1, 'santa-ifigenia', $2::jsonb)", [campaign, entries]))).rejects.toThrow(/Só o mestre/);
    expect(await as(db, ana, () => one(db, "select public.import_adventure($1, 'santa-ifigenia', $2::jsonb) as n", [campaign, entries]))).toEqual({ n: 3 });
    expect(await one(db, "select adventure_id from public.campaigns where id = $1", [campaign])).toEqual({ adventure_id: "santa-ifigenia" });
    const rows = await all<{ name: string; revealed: boolean; campaign_ids: string[]; data: Record<string, string> }>(
      db,
      "select name, revealed, campaign_ids, data from public.compendium_entries where space_id is not null order by number",
    );
    expect(rows.map((r) => r.name)).toEqual(["Tomé", "Badalo de bronze", "Porão do navio"]);
    expect(rows.every((r) => !r.revealed && r.campaign_ids[0] === campaign)).toBe(true);
    expect(rows[0]!.data).toMatchObject({ arte: "o\n|", aventura: "santa-ifigenia", aventuraChave: "personagem:tome" });
  });

  it("importar de novo (ou em outra campanha) não repete: só liga", async () => {
    expect(await as(db, ana, () => one(db, "select public.import_adventure($1, 'santa-ifigenia', $2::jsonb) as n", [campaign, entries]))).toEqual({ n: 0 });
    expect(await as(db, ana, () => one(db, "select public.import_adventure($1, 'santa-ifigenia', $2::jsonb) as n", [other, entries]))).toEqual({ n: 0 });
    const r = await one<{ c: number; ids: string[] }>(
      db,
      "select count(*)::int as c, (select campaign_ids from public.compendium_entries where space_id is not null limit 1) as ids from public.compendium_entries where space_id is not null",
    );
    expect(r.c).toBe(3);
    expect(r.ids.sort()).toEqual([campaign, other].sort());
  });
});
