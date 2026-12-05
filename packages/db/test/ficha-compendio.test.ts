import { beforeAll, describe, expect, it } from "vitest";
import { as, createTestDb, createUser, type Db } from "./harness";

const one = async <T>(db: Db, sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows[0]!;
const entry = (space: string, kind: string, name: string) =>
  `select public.save_compendium_entry(null, '${space}', null, '${kind}', '${name}', '', '', 'https://x/a.png', null, null, '#112233', '{}'::jsonb, '{}', true) as id`;

describe("ficha ↔ compêndio", () => {
  let db: Db;
  let ana: string; // mestre
  let bruno: string; // jogador
  let space: string;
  let campaign: string;
  let lira: string;

  beforeAll(async () => {
    db = await createTestDb();
    ana = await createUser(db, "Ana");
    bruno = await createUser(db, "Bruno");
    space = await as(db, ana, async () => (await one<{ id: string }>(db, "select public.create_space('Vel') as id")).id);
    const code = await as(db, ana, async () => (await one<{ c: string }>(db, "select public.create_invite($1) as c", [space])).c);
    await as(db, bruno, () => db.query("select public.accept_invite($1)", [code]));
    campaign = await as(db, ana, async () => (await one<{ id: string }>(db, "select public.create_campaign($1, 'A Maldição') as id", [space])).id);
    await as(db, ana, () => db.query("select public.set_campaign_member($1, $2, 'jogador')", [campaign, bruno]));
    lira = await as(db, bruno, async () => (await one<{ id: string }>(db, "insert into public.characters (campaign_id, owner_id, kind, name, color) values ($1, $2, 'pc', 'Lira', '#4fb3a9') returning id", [campaign, bruno])).id);
  });

  it("o mestre cria a entrada a partir da ficha; ficam ligadas; o jogador não cria", async () => {
    await expect(as(db, bruno, () => db.query("select public.create_entry_from_character($1)", [lira]))).rejects.toThrow(/Só o mestre/);
    const id = await as(db, ana, async () => (await one<{ id: string }>(db, "select public.create_entry_from_character($1) as id", [lira])).id);
    const e = await one<{ name: string; kind: string; revealed: boolean; color: string }>(db, "select name, kind, revealed, color from public.compendium_entries where id = $1", [id]);
    expect(e).toEqual({ name: "Lira", kind: "personagem", revealed: true, color: "#4fb3a9" });
    expect((await one<{ entry_id: string }>(db, "select entry_id from public.characters where id = $1", [lira])).entry_id).toBe(id);
    // De novo: devolve a mesma (não duplica).
    expect((await as(db, ana, () => one<{ id: string }>(db, "select public.create_entry_from_character($1) as id", [lira]))).id).toBe(id);
  });

  it("mudou num lado, muda no outro (nome, imagem, cor)", async () => {
    const id = (await one<{ entry_id: string }>(db, "select entry_id from public.characters where id = $1", [lira])).entry_id;
    await as(db, bruno, () => db.query("update public.characters set name = 'Lira, a Batedora' where id = $1", [lira]));
    expect((await one<{ name: string }>(db, "select name from public.compendium_entries where id = $1", [id])).name).toBe("Lira, a Batedora");
    await as(db, ana, () => db.query("select public.save_compendium_entry($1, null, null, 'personagem', 'Lira', '', '', 'https://x/lira.png', null, null, '#aa0000', '{}'::jsonb, '{}', true)", [id]));
    expect(await one(db, "select name, portrait_url, color from public.characters where id = $1", [lira])).toEqual({ name: "Lira", portrait_url: "https://x/lira.png", color: "#aa0000" });
  });

  it("ligar uma ficha a uma entrada existente traz o nome dela; uma ficha por campanha; só personagem ou criatura do Cenário", async () => {
    const lobo = await as(db, ana, async () => (await one<{ id: string }>(db, entry(space, "criatura", "Lobo"))).id);
    const npc = await as(db, ana, async () => (await one<{ id: string }>(db, "insert into public.characters (campaign_id, kind, name) values ($1, 'npc', 'Sem nome') returning id", [campaign])).id);
    await expect(as(db, bruno, () => db.query("select public.link_character_entry($1, $2)", [npc, lobo]))).rejects.toThrow(/Só o mestre/);
    await as(db, ana, () => db.query("select public.link_character_entry($1, $2)", [npc, lobo]));
    expect(await one(db, "select name, color, portrait_url from public.characters where id = $1", [npc])).toEqual({ name: "Lobo", color: "#112233", portrait_url: "https://x/a.png" });
    const outro = await as(db, ana, async () => (await one<{ id: string }>(db, "insert into public.characters (campaign_id, kind, name) values ($1, 'npc', 'Outro') returning id", [campaign])).id);
    await expect(as(db, ana, () => db.query("select public.link_character_entry($1, $2)", [outro, lobo]))).rejects.toThrow(/já tem uma ficha/);
    const item = await as(db, ana, async () => (await one<{ id: string }>(db, entry(space, "item", "Lanterna"))).id);
    await expect(as(db, ana, () => db.query("select public.link_character_entry($1, $2)", [outro, item]))).rejects.toThrow(/personagem ou criatura/);
    await expect(as(db, bruno, () => db.query("update public.characters set entry_id = $2 where id = $1", [lira, lobo]))).rejects.toThrow(/permission denied/);
    // Desligar: a entrada fica, a ficha deixa de seguir.
    await as(db, ana, () => db.query("select public.link_character_entry($1, null)", [npc]));
    await as(db, ana, () => db.query("update public.characters set name = 'Lobo velho' where id = $1", [npc]));
    expect((await one<{ name: string }>(db, "select name from public.compendium_entries where id = $1", [lobo])).name).toBe("Lobo");
  });
});
