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

  it("asset de saga é um só, venha de qual aventura vier", async () => {
    const a = JSON.stringify([{ key: "saga:sino-de-vel:badalo", kind: "item", name: "Badalo de bronze" }]);
    expect(await as(db, ana, () => one(db, "select public.import_adventure($1, 'santa-ifigenia', $2::jsonb) as n", [campaign, a]))).toEqual({ n: 1 });
    expect(await as(db, ana, () => one(db, "select public.import_adventure($1, 'farol-de-vel', $2::jsonb) as n", [other, a]))).toEqual({ n: 0 });
    const r = await one<{ tags: string[]; ids: string[] }>(db, "select tags, campaign_ids as ids from public.compendium_entries where data->>'aventuraChave' = 'saga:sino-de-vel:badalo'");
    expect(r.tags.sort()).toEqual(["aventura:farol-de-vel", "aventura:santa-ifigenia"]);
    expect(r.ids.sort()).toEqual([campaign, other].sort());
    // Chave local igual em outra aventura não se mistura.
    const l = JSON.stringify([{ key: "item:badalo", kind: "item", name: "Badalo" }]);
    expect(await as(db, ana, () => one(db, "select public.import_adventure($1, 'farol-de-vel', $2::jsonb) as n", [other, l]))).toEqual({ n: 1 });
  });

  it("importar de novo (ou em outra campanha) não repete: só liga", async () => {
    expect(await as(db, ana, () => one(db, "select public.import_adventure($1, 'santa-ifigenia', $2::jsonb) as n", [campaign, entries]))).toEqual({ n: 0 });
    expect(await as(db, ana, () => one(db, "select public.import_adventure($1, 'santa-ifigenia', $2::jsonb) as n", [other, entries]))).toEqual({ n: 0 });
    const r = await one<{ c: number; ids: string[] }>(
      db,
      "select count(*)::int as c, (select campaign_ids from public.compendium_entries where name = 'Tomé') as ids from public.compendium_entries where 'aventura:santa-ifigenia' = any (tags) and data->>'aventuraChave' not like 'saga:%'",
    );
    expect(r.c).toBe(3);
    expect(r.ids.sort()).toEqual([campaign, other].sort());
  });
});

describe("dado principal da campanha", () => {
  it("nasce d20; só o mestre muda; só dados válidos", async () => {
    const db = await createTestDb();
    const ana = await createUser(db, "Ana");
    const bruno = await createUser(db, "Bruno");
    const space = await as(db, ana, async () => (await one<{ id: string }>(db, "select public.create_space('Vel') as id")).id);
    const camp = await as(db, ana, async () => (await one<{ id: string }>(db, "select public.create_campaign($1, 'Seis') as id", [space])).id);
    expect(await one(db, "select default_die from public.campaigns where id = $1", [camp])).toEqual({ default_die: 20 });
    await as(db, ana, () => db.query("select public.set_campaign_die($1, 6)", [camp]));
    expect(await one(db, "select default_die from public.campaigns where id = $1", [camp])).toEqual({ default_die: 6 });
    await expect(as(db, ana, () => db.query("select public.set_campaign_die($1, 7)", [camp]))).rejects.toThrow(/inválido/);
    await expect(as(db, bruno, () => db.query("select public.set_campaign_die($1, 12)", [camp]))).rejects.toThrow(/Só o mestre/);
  });
});

describe("estilo de dados na conta", () => {
  it("cada um guarda o seu; quem divide o Cenário lê; campanha só para membro", async () => {
    const db = await createTestDb();
    const ana = await createUser(db, "Ana");
    const bruno = await createUser(db, "Bruno");
    const space = await as(db, ana, async () => (await one<{ id: string }>(db, "select public.create_space('Vel') as id")).id);
    const code = await as(db, ana, async () => (await one<{ c: string }>(db, "select public.create_invite($1) as c", [space])).c);
    await as(db, bruno, () => db.query("select public.accept_invite($1)", [code]));
    const camp = await as(db, ana, async () => (await one<{ id: string }>(db, "select public.create_campaign($1, 'Dados') as id", [space])).id);
    await as(db, ana, () => db.query("select public.set_my_dice_style($1::jsonb)", [JSON.stringify({ fonte: "terminal", cor: "#d4a24c" })]));
    await as(db, ana, () => db.query("select public.set_my_campaign_dice_style($1, $2::jsonb)", [camp, JSON.stringify({ cor: "#2f6b3a" })]));
    const seen = await as(db, bruno, () => one<{ dice_style: { fonte: string } }>(db, "select dice_style from public.profiles where id = $1", [ana]));
    expect(seen.dice_style.fonte).toBe("terminal");
    await expect(as(db, bruno, () => db.query("select public.set_my_campaign_dice_style($1, '{}'::jsonb)", [camp]))).rejects.toThrow(/não está/);
  });
});
