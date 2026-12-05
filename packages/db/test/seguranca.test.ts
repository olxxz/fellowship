import { beforeAll, describe, expect, it } from "vitest";
import { as, createTestDb, createUser, type Db } from "./harness";

const one = async <T>(db: Db, sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows[0]!;
const all = async <T>(db: Db, sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows;

describe("segurança: linhas e véus, cartão X", () => {
  let db: Db;
  let ana: string; // dona e mestre
  let bruno: string; // jogador
  let carla: string; // no Cenário, fora da campanha
  let campaign: string;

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

  it("anônimo de verdade: ninguém lê quem escreveu, nem o mestre; só a pessoa sabe que é dela", async () => {
    const anon = await as(db, bruno, async () => (await one<{ id: string }>(db, "select public.add_safety($1, 'linha', '  aranhas   gigantes ') as id", [campaign])).id);
    await as(db, bruno, () => db.query("select public.add_safety($1, 'veu', 'tortura', false)", [campaign]));
    type Row = { id: string; kind: string; body: string; author_name: string | null; mine: boolean };
    const forAna = await as(db, ana, () => all<Row>(db, "select id, kind, body, author_name, mine from public.safety_list($1)", [campaign]));
    expect(forAna).toEqual([
      { id: anon, kind: "linha", body: "aranhas gigantes", author_name: null, mine: false },
      expect.objectContaining({ kind: "veu", body: "tortura", author_name: "Bruno", mine: false }),
    ]);
    const forBruno = await as(db, bruno, () => all<Row>(db, "select mine from public.safety_list($1)", [campaign]));
    expect(forBruno.every((r) => r.mine)).toBe(true);
    // A tabela não se lê direto (é o que guarda o autor).
    await expect(as(db, ana, () => db.query("select author_id from public.campaign_safety"))).rejects.toThrow(/permission denied/);
    await expect(as(db, bruno, () => db.query("insert into public.campaign_safety (campaign_id, kind, body) values ($1, 'linha', 'x')", [campaign]))).rejects.toThrow(
      /permission denied/,
    );
  });

  it("quem está fora da campanha não lê nem põe; texto e tipo validados", async () => {
    await expect(as(db, carla, () => db.query("select * from public.safety_list($1)", [campaign]))).rejects.toThrow(/Só quem está na campanha/);
    await expect(as(db, carla, () => db.query("select public.add_safety($1, 'linha', 'x')", [campaign]))).rejects.toThrow(/Só quem está na campanha/);
    await expect(as(db, bruno, () => db.query("select public.add_safety($1, 'muro', 'x')", [campaign]))).rejects.toThrow(/linha ou véu/);
    await expect(as(db, bruno, () => db.query("select public.add_safety($1, 'linha', '   ')", [campaign]))).rejects.toThrow(/1 a 140/);
    await expect(as(db, bruno, () => db.query("select public.add_safety($1, 'linha', $2)", [campaign, "x".repeat(141)]))).rejects.toThrow(/1 a 140/);
  });

  it("tira o próprio; o mestre tira qualquer um; os outros não", async () => {
    const mine = await as(db, ana, async () => (await one<{ id: string }>(db, "select public.add_safety($1, 'linha', 'do mestre') as id", [campaign])).id);
    await expect(as(db, bruno, () => db.query("select public.remove_safety($1)", [mine]))).rejects.toThrow(/Só quem escreveu/);
    const ofBruno = (await as(db, bruno, () => all<{ id: string; mine: boolean }>(db, "select id, mine from public.safety_list($1)", [campaign]))).find((r) => r.mine)!.id;
    await as(db, ana, () => db.query("select public.remove_safety($1)", [ofBruno]));
    await as(db, ana, () => db.query("select public.remove_safety($1)", [mine]));
    expect(await as(db, ana, () => all(db, "select 1 from public.safety_list($1)", [campaign]))).toHaveLength(1);
  });

  it("cartão X: sem saber quem tocou; um aviso por vez; só quem está na campanha", async () => {
    await as(db, bruno, () => db.query("select public.tap_x_card($1)", [campaign]));
    await as(db, ana, () => db.query("select public.tap_x_card($1)", [campaign]));
    const taps = await as(db, ana, () => all<Record<string, unknown>>(db, "select * from public.x_card_taps"));
    expect(taps).toHaveLength(1);
    expect(Object.keys(taps[0]!).sort()).toEqual(["campaign_id", "created_at", "id"]);
    expect(await as(db, bruno, () => all(db, "select 1 from public.x_card_taps"))).toHaveLength(1);
    expect(await as(db, carla, () => all(db, "select 1 from public.x_card_taps"))).toHaveLength(0);
    await expect(as(db, carla, () => db.query("select public.tap_x_card($1)", [campaign]))).rejects.toThrow(/Só quem está na campanha/);
    await expect(as(db, bruno, () => db.query("insert into public.x_card_taps (campaign_id) values ($1)", [campaign]))).rejects.toThrow(/permission denied/);
    // Passados os 15 s, outro toque é outro aviso.
    await db.query("update public.x_card_taps set created_at = now() - interval '20 seconds'");
    await as(db, bruno, () => db.query("select public.tap_x_card($1)", [campaign]));
    expect(await all(db, "select 1 from public.x_card_taps")).toHaveLength(2);
  });
});
