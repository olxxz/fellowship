import { beforeAll, describe, expect, it } from "vitest";
import { as, createTestDb, createUser, type Db } from "./harness";

const one = async <T>(db: Db, sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows[0]!;
const all = async <T>(db: Db, sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows;

describe("mapa da Mesa", () => {
  let db: Db;
  let ana: string; // mestre
  let bruno: string; // jogador
  let carla: string; // jogadora
  let campaign: string;

  beforeAll(async () => {
    db = await createTestDb();
    ana = await createUser(db, "Ana");
    bruno = await createUser(db, "Bruno");
    carla = await createUser(db, "Carla");
    const space = await as(db, ana, async () => (await one<{ id: string }>(db, "select public.create_space('Vel') as id")).id);
    const code = await as(db, ana, async () => (await one<{ c: string }>(db, "select public.create_invite($1) as c", [space])).c);
    for (const u of [bruno, carla]) await as(db, u, () => db.query("select public.accept_invite($1)", [code]));
    campaign = await as(db, ana, async () => (await one<{ id: string }>(db, "select public.create_campaign($1, 'A Maldição') as id", [space])).id);
    for (const u of [bruno, carla]) await as(db, ana, () => db.query("select public.set_campaign_member($1, $2, 'jogador')", [campaign, u]));
    for (const [u, n] of [[bruno, "Bjørn"], [carla, "Lia"]] as const) {
      await as(db, u, () => db.query("insert into public.characters (campaign_id, owner_id, name) values ($1, $2, $3)", [campaign, u, n]));
    }
  });

  let scene: string;
  let prep: string;

  it("cenas: só o mestre cria; jogadores veem só a mostrada", async () => {
    await expect(as(db, bruno, () => db.query("select public.create_map_scene($1, 'Castelo', null)", [campaign]))).rejects.toThrow(/Só o mestre/);
    scene = await as(db, ana, async () => (await one<{ id: string }>(db, "select public.create_map_scene($1, 'Castelo', 'https://x/m.png') as id", [campaign])).id);
    prep = await as(db, ana, async () => (await one<{ id: string }>(db, "select public.create_map_scene($1, 'Cripta', null) as id", [campaign])).id);
    expect(await as(db, bruno, () => all(db, "select id from public.map_scenes"))).toHaveLength(0);
    await as(db, ana, () => db.query("select public.show_map_scene($1, $2)", [campaign, scene]));
    expect(await as(db, bruno, () => all(db, "select name from public.map_scenes"))).toEqual([{ name: "Castelo" }]);
    expect(await as(db, ana, () => all(db, "select name from public.map_scenes"))).toHaveLength(2);
    await as(db, ana, () => db.query("select public.update_map_scene($1, 'Castelo', 'https://x/m.png', 0.05, 0.2, 0.3, true)", [scene]));
    expect(await one(db, "select grid_cell, grid_x from public.map_scenes where id = $1", [scene])).toMatchObject({ grid_cell: expect.closeTo(0.05, 4), grid_x: expect.closeTo(0.2, 4) });
  });

  it("fichas: uma por personagem por cena; escondidas e da cena preparada não aparecem para jogadores", async () => {
    expect((await as(db, ana, () => one<{ n: number }>(db, "select public.add_character_tokens($1) as n", [scene]))).n).toBe(2);
    expect((await as(db, ana, () => one<{ n: number }>(db, "select public.add_character_tokens($1) as n", [scene]))).n).toBe(0);
    await expect(as(db, bruno, () => db.query("select public.add_map_token($1, 'Lobo', '#aa0000', null, 'ficha', 1, 0.5, 0.5, false)", [scene]))).rejects.toThrow(/Só o mestre/);
    const lobo = await as(db, ana, async () => (await one<{ id: string }>(db, "select public.add_map_token($1, 'Lobo', '#aa0000', null, 'ficha', 2, 0.5, 0.5, true) as id", [scene])).id);
    await as(db, ana, () => db.query("select public.add_map_token($1, 'Baú', '#000000', null, 'objeto', 1, 0.2, 0.2, false)", [prep]));
    expect(await as(db, bruno, () => all(db, "select label from public.map_tokens where kind <> 'mapa' order by label"))).toEqual([{ label: "Bjørn" }, { label: "Lia" }]);
    // A imagem da cena virou uma peça de mapa.
    expect(await as(db, bruno, () => all(db, "select kind, w from public.map_tokens where kind = 'mapa'"))).toEqual([{ kind: "mapa", w: 20 }]);
    expect(await as(db, ana, () => all(db, "select label from public.map_tokens where kind <> 'mapa'"))).toHaveLength(4);
    // Notas e vida: só o mestre.
    await as(db, ana, () => db.query("select public.set_token_notes($1, 'Fere com mordida', 7, 11)", [lobo]));
    expect(await as(db, bruno, () => all(db, "select * from public.map_token_notes"))).toHaveLength(0);
    expect(await as(db, ana, () => one(db, "select hp, hp_max from public.map_token_notes where token_id = $1", [lobo]))).toEqual({ hp: 7, hp_max: 11 });
    // Biblioteca.
    await as(db, ana, () => db.query("select public.save_token_preset($1)", [lobo]));
    expect(await as(db, ana, () => one(db, "select label, size, hp_max from public.token_presets"))).toEqual({ label: "Lobo", size: 2, hp_max: 11 });
    expect(await as(db, bruno, () => all(db, "select * from public.token_presets"))).toHaveLength(0);
    // Mostrar: o mestre revela o lobo.
    await as(db, ana, () => db.query("select public.update_map_token($1, 'Lobo', '#aa0000', null, 2, false, 'claw')", [lobo]));
    expect(await one(db, "select icon from public.map_tokens where id = $1", [lobo])).toEqual({ icon: "claw" });
    await as(db, ana, () => db.query("select public.style_map_token($1, 'none', '#FF0000', true, 'fill')", [lobo]));
    expect(await one(db, "select fill, icon_color, icon_fill, border from public.map_tokens where id = $1", [lobo])).toEqual({ fill: "none", icon_color: "#ff0000", icon_fill: true, border: "fill" });
    await as(db, ana, () => db.query("select public.rotate_map_token($1, -90)", [lobo]));
    expect(await one(db, "select rotation from public.map_tokens where id = $1", [lobo])).toEqual({ rotation: 270 });
    await expect(as(db, bruno, () => db.query("select public.rotate_map_token($1, 0)", [lobo]))).rejects.toThrow(/Só o mestre/);
    await as(db, ana, () => db.query("select public.set_scene_floor($1, 'grama')", [scene]));
    expect(await one(db, "select floor from public.map_scenes where id = $1", [scene])).toEqual({ floor: "grama" });
    expect(await as(db, bruno, () => all(db, "select label from public.map_tokens where kind <> 'mapa'"))).toHaveLength(3);
  });

  it("jogador move só a ficha dele; o mestre move qualquer uma", async () => {
    const bjorn = (await one<{ id: string }>(db, "select id from public.map_tokens where label = 'Bjørn'")).id;
    const lia = (await one<{ id: string }>(db, "select id from public.map_tokens where label = 'Lia'")).id;
    await as(db, bruno, () => db.query("select public.move_map_token($1, 0.3, 0.4)", [bjorn]));
    expect(await one(db, "select x, y from public.map_tokens where id = $1", [bjorn])).toMatchObject({ x: expect.closeTo(0.3, 3), y: expect.closeTo(0.4, 3) });
    await expect(as(db, bruno, () => db.query("select public.move_map_token($1, 0.1, 0.1)", [lia]))).rejects.toThrow(/só move as fichas dos seus/);
    await as(db, ana, () => db.query("select public.move_map_token($1, 2, -1)", [lia]));
    // Sem limite: posições em quadrados.
    expect(await one(db, "select x, y from public.map_tokens where id = $1", [lia])).toEqual({ x: 2, y: -1 });
    // Ninguém escreve direto na tabela.
    await expect(as(db, bruno, () => db.query("update public.map_tokens set x = 0 where id = $1", [lia]))).rejects.toThrow(/permission denied/);
    // Cena trocada: a ficha dele na cena antiga não se move mais.
    await as(db, ana, () => db.query("select public.show_map_scene($1, $2)", [campaign, prep]));
    await expect(as(db, bruno, () => db.query("select public.move_map_token($1, 0.5, 0.5)", [bjorn]))).rejects.toThrow(/só move/);
  });

  it("reabrir a última sessão", async () => {
    await expect(as(db, ana, () => db.query("select public.reopen_session($1)", [campaign]))).rejects.toThrow(/Nenhuma sessão/);
    await as(db, ana, () => db.query("select public.start_session($1, 'Primeira')", [campaign]));
    await expect(as(db, ana, () => db.query("select public.reopen_session($1)", [campaign]))).rejects.toThrow(/Já existe/);
    await as(db, ana, () => db.query("select public.end_session($1)", [campaign]));
    await expect(as(db, bruno, () => db.query("select public.reopen_session($1)", [campaign]))).rejects.toThrow(/Só o mestre/);
    expect(await as(db, ana, () => one<{ n: number }>(db, "select public.reopen_session($1) as n", [campaign]))).toEqual({ n: 1 });
    expect(await one(db, "select ended_at from public.campaign_sessions where campaign_id = $1", [campaign])).toEqual({ ended_at: null });
  });
});
