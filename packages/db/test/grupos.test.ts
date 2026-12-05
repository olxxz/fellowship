import { beforeAll, describe, expect, it } from "vitest";
import { as, createTestDb, createUser, type Db } from "./harness";

const one = async <T>(db: Db, sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows[0]!;
const all = async <T>(db: Db, sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows;
const entry = (space: string, kind: string, name: string, revealed = true) =>
  `select public.save_compendium_entry(null, '${space}', null, '${kind}', '${name}', '', '', null, null, null, null, '{}'::jsonb, '{}', ${revealed}) as id`;

describe("grupos e instituições", () => {
  let db: Db;
  let ana: string; // dona e mestre
  let bruno: string; // jogador
  let space: string;
  let other: string; // outro Cenário
  let campaign: string;
  let lira: string; // personagem do Bruno
  let segredo: string; // NPC escondido
  let grupo: string;
  let guilda: string;

  beforeAll(async () => {
    db = await createTestDb();
    ana = await createUser(db, "Ana");
    bruno = await createUser(db, "Bruno");
    space = await as(db, ana, async () => (await one<{ id: string }>(db, "select public.create_space('Vel') as id")).id);
    other = await as(db, ana, async () => (await one<{ id: string }>(db, "select public.create_space('Outro') as id")).id);
    const code = await as(db, ana, async () => (await one<{ c: string }>(db, "select public.create_invite($1) as c", [space])).c);
    await as(db, bruno, () => db.query("select public.accept_invite($1)", [code]));
    campaign = await as(db, ana, async () => (await one<{ id: string }>(db, "select public.create_campaign($1, 'A Maldição') as id", [space])).id);
    await as(db, ana, () => db.query("select public.set_campaign_member($1, $2, 'jogador')", [campaign, bruno]));
    lira = await as(db, bruno, async () => (await one<{ id: string }>(db, "insert into public.characters (campaign_id, owner_id, kind, name) values ($1, $2, 'pc', 'Lira') returning id", [campaign, bruno])).id);
    segredo = await as(db, ana, async () => (await one<{ id: string }>(db, "insert into public.characters (campaign_id, kind, name, revealed) values ($1, 'npc', 'Espião', false) returning id", [campaign])).id);
    grupo = await as(db, ana, async () => (await one<{ id: string }>(db, entry(space, "grupo", "Os Lanternas"))).id);
    guilda = await as(db, ana, async () => (await one<{ id: string }>(db, entry(space, "faccao", "Guilda do Farol"))).id);
  });

  it("quem cuida do compêndio põe personagens e entradas como membros, com papel", async () => {
    await as(db, ana, () => db.query("select public.add_entry_member($1, $2, null, ' líder ')", [grupo, lira]));
    await as(db, ana, () => db.query("select public.add_entry_member($1, null, $2, null)", [guilda, grupo]));
    await as(db, ana, () => db.query("select public.add_entry_member($1, $2, null, null)", [guilda, segredo]));
    expect(await as(db, bruno, () => all(db, "select role from public.entry_members where entry_id = $1", [grupo]))).toEqual([{ role: "líder" }]);
    await expect(as(db, bruno, () => db.query("select public.add_entry_member($1, $2, null, null)", [guilda, lira]))).rejects.toThrow(/Só quem cuida/);
    await expect(as(db, bruno, () => db.query("insert into public.entry_members (entry_id, space_id, character_id) values ($1, $2, $3)", [guilda, space, lira]))).rejects.toThrow(/permission denied/);
  });

  it("NPC escondido não aparece para o jogador nem como alguém na lista", async () => {
    expect(await as(db, ana, () => all(db, "select 1 from public.entry_members where entry_id = $1", [guilda]))).toHaveLength(2);
    expect(await as(db, bruno, () => all(db, "select member_entry_id from public.entry_members where entry_id = $1", [guilda]))).toEqual([{ member_entry_id: grupo }]);
  });

  it("validações: só grupo e facção têm membros; nada de outro Cenário; nada repetido; nem a própria entrada", async () => {
    const item = await as(db, ana, async () => (await one<{ id: string }>(db, entry(space, "item", "Lanterna"))).id);
    await expect(as(db, ana, () => db.query("select public.add_entry_member($1, $2, null, null)", [item, lira]))).rejects.toThrow(/Só grupos e facções/);
    await expect(as(db, ana, () => db.query("select public.add_entry_member($1, null, $2, null)", [grupo, item]))).rejects.toThrow(/Membro:/);
    await expect(as(db, ana, () => db.query("select public.add_entry_member($1, null, $1, null)", [grupo]))).rejects.toThrow(/Membro:/);
    await expect(as(db, ana, () => db.query("select public.add_entry_member($1, $2, null, null)", [grupo, lira]))).rejects.toThrow(/Já é membro/);
    await expect(as(db, ana, () => db.query("select public.add_entry_member($1, $2, $3, null)", [grupo, lira, item]))).rejects.toThrow(/Escolha um/);
    const fora = await as(db, ana, async () => (await one<{ id: string }>(db, entry(other, "personagem", "Estranho"))).id);
    await expect(as(db, ana, () => db.query("select public.add_entry_member($1, null, $2, null)", [grupo, fora]))).rejects.toThrow(/Membro:/);
    await expect(as(db, ana, () => db.query("select public.add_entry_member($1, $2, null, $3)", [guilda, lira, "x".repeat(41)]))).rejects.toThrow(/40/);
  });

  it("muda o papel e tira; apagar o personagem tira dos grupos", async () => {
    const id = (await one<{ id: string }>(db, "select id from public.entry_members where entry_id = $1 and character_id = $2", [grupo, lira])).id;
    await expect(as(db, bruno, () => db.query("select public.set_entry_member_role($1, 'x')", [id]))).rejects.toThrow(/Só quem cuida/);
    await as(db, ana, () => db.query("select public.set_entry_member_role($1, 'batedora')", [id]));
    expect((await one<{ role: string }>(db, "select role from public.entry_members where id = $1", [id])).role).toBe("batedora");
    await as(db, ana, () => db.query("select public.remove_entry_member($1)", [id]));
    expect(await all(db, "select 1 from public.entry_members where id = $1", [id])).toHaveLength(0);
    await as(db, ana, () => db.query("select public.add_entry_member($1, $2, null, null)", [grupo, lira]));
    await db.query("delete from public.characters where id = $1", [lira]);
    expect(await all(db, "select 1 from public.entry_members where character_id = $1", [lira])).toHaveLength(0);
  });
});
