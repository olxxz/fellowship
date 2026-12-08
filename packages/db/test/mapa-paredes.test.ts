import { beforeAll, describe, expect, it } from "vitest";
import { as, createTestDb, createUser, type Db } from "./harness";

const one = async <T>(db: Db, sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows[0]!;
const all = async <T>(db: Db, sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows;

describe("mapa, fase 3: importar mapas com paredes, portas e luzes", () => {
  let db: Db;
  let ana: string; // mestre
  let bruno: string; // jogador
  let edu: string; // espectador
  let carla: string; // de fora da campanha
  let campaign: string;

  const walls = [
    {
      kind: "parede",
      points: [
        [0, 0],
        [10.12345, 0],
        [10, 6],
      ],
    },
    {
      kind: "objeto",
      points: [
        [4, 4],
        [5, 4],
      ],
    },
    {
      kind: "porta",
      points: [
        [4.5, 0],
        [5.5, 0],
      ],
      aberta: true,
    },
    // "aberta" numa parede é ignorado.
    {
      kind: "parede",
      points: [
        [0, 6],
        [10, 6],
      ],
      aberta: true,
    },
  ];
  const lights = [{ x: 2, y: 2, raio: 4, cor: "#eccd8b", intensidade: 0.8 }];

  const importMap = (u: string, w: unknown = walls, l: unknown = lights, url: string | null = "https://exemplo.com/mapa.webp") =>
    as(db, u, async () =>
      (
        await one<{ id: string }>(db, "select public.import_map_scene($1, 'Taverna', $2, 10, 6, $3::jsonb, $4::jsonb) as id", [
          campaign,
          url,
          JSON.stringify(w),
          JSON.stringify(l),
        ])
      ).id,
    );

  beforeAll(async () => {
    db = await createTestDb();
    ana = await createUser(db, "Ana");
    bruno = await createUser(db, "Bruno");
    edu = await createUser(db, "Edu");
    carla = await createUser(db, "Carla");
    const space = await as(db, ana, async () => (await one<{ id: string }>(db, "select public.create_space('Vel') as id")).id);
    const code = await as(db, ana, async () => (await one<{ c: string }>(db, "select public.create_invite($1) as c", [space])).c);
    for (const u of [bruno, edu, carla]) await as(db, u, () => db.query("select public.accept_invite($1)", [code]));
    campaign = await as(db, ana, async () => (await one<{ id: string }>(db, "select public.create_campaign($1, 'A Maldição') as id", [space])).id);
    await as(db, ana, () => db.query("select public.set_campaign_member($1, $2, 'jogador')", [campaign, bruno]));
    await as(db, ana, () => db.query("select public.set_campaign_member($1, $2, 'espectador')", [campaign, edu]));
  });

  it("o mestre importa: cena com a imagem do tamanho do mapa, paredes, portas e luzes", async () => {
    const scene = await importMap(ana);
    expect(await one(db, "select name, grid_cell from public.map_scenes where id = $1", [scene])).toEqual({ name: "Taverna", grid_cell: 1 });
    expect(await one(db, "select kind, x, y, w, h, image_url from public.map_tokens where scene_id = $1", [scene])).toEqual({
      kind: "mapa",
      x: 0,
      y: 0,
      w: 10,
      h: 6,
      image_url: "https://exemplo.com/mapa.webp",
    });
    const rows = await all<{ kind: string; points: number[][]; aberta: boolean }>(db, "select kind, points, aberta from public.map_walls where scene_id = $1 order by kind, aberta", [scene]);
    expect(rows.map((r) => [r.kind, r.aberta])).toEqual([
      ["objeto", false],
      ["parede", false],
      ["parede", false],
      ["porta", true],
    ]);
    expect(rows.find((r) => r.points.length === 3)?.points[1]).toEqual([10.123, 0]);
    expect(await one(db, "select x, y, raio, cor, intensidade from public.map_lights where scene_id = $1", [scene])).toEqual({ x: 2, y: 2, raio: 4, cor: "#eccd8b", intensidade: 0.8 });
  });

  it("só o mestre importa; o que vier errado é recusado", async () => {
    await expect(importMap(bruno)).rejects.toThrow(/Só o mestre/);
    await expect(importMap(ana, [{ kind: "muro", points: [[0, 0], [1, 1]] }])).rejects.toThrow(/Parede inválida/);
    await expect(importMap(ana, [{ kind: "porta", points: [[0, 0], [1, 1], [2, 2]] }])).rejects.toThrow(/Parede inválida/);
    await expect(importMap(ana, [{ kind: "parede", points: "x" }])).rejects.toThrow(/Parede inválida/);
    await expect(importMap(ana, [{ kind: "parede", points: [[0, 0], [1, "a"]] }])).rejects.toThrow(/Pontos inválidos/);
    await expect(importMap(ana, walls, [{ x: "a", y: 1, raio: 2 }])).rejects.toThrow(/Luz inválida/);
    await expect(importMap(ana, walls, [{ x: 1, y: 1, raio: 0 }])).rejects.toThrow(/Luz inválida/);
    const many = Array.from({ length: 5001 }, () => ({ kind: "parede", points: [[0, 0], [1, 0]] }));
    await expect(importMap(ana, many)).rejects.toThrow(/paredes demais/);
    await expect(as(db, ana, () => db.query("select public.import_map_scene($1, 'X', null, 0, 6, '[]', '[]')", [campaign]))).rejects.toThrow(/Tamanho do mapa/);
  });

  it("jogadores e espectadores veem só as paredes da cena mostrada; quem é de fora, nada", async () => {
    const shown = await importMap(ana, walls, lights, null);
    const hidden = await importMap(ana);
    await as(db, ana, () => db.query("select public.show_map_scene($1, $2)", [campaign, shown]));
    for (const u of [bruno, edu]) {
      const seen = await as(db, u, () => all<{ scene_id: string }>(db, "select distinct scene_id from public.map_walls"));
      expect(seen.map((r) => r.scene_id)).toEqual([shown]);
      expect(await as(db, u, () => all(db, "select id from public.map_lights where scene_id = $1", [hidden]))).toHaveLength(0);
    }
    expect(await as(db, carla, () => all(db, "select id from public.map_walls"))).toHaveLength(0);
    // Sem imagem, a cena não ganha peça de mapa.
    expect(await one(db, "select count(*)::int as n from public.map_tokens where scene_id = $1", [shown])).toEqual({ n: 0 });
  });

  it("portas: o mestre abre e fecha; jogador não; parede não é porta", async () => {
    const scene = await importMap(ana);
    const door = (await one<{ id: string }>(db, "select id from public.map_walls where scene_id = $1 and kind = 'porta'", [scene])).id;
    const wall = (await one<{ id: string }>(db, "select id from public.map_walls where scene_id = $1 and kind = 'parede' limit 1", [scene])).id;
    await as(db, ana, () => db.query("select public.set_map_door($1, false)", [door]));
    expect(await one(db, "select aberta from public.map_walls where id = $1", [door])).toEqual({ aberta: false });
    await expect(as(db, bruno, () => db.query("select public.set_map_door($1, true)", [door]))).rejects.toThrow(/Só o mestre/);
    await expect(as(db, ana, () => db.query("select public.set_map_door($1, true)", [wall]))).rejects.toThrow(/Porta não encontrada/);
  });

  it("tirar as paredes e luzes de uma cena (a imagem fica)", async () => {
    const scene = await importMap(ana);
    await expect(as(db, bruno, () => db.query("select public.clear_map_structure($1)", [scene]))).rejects.toThrow(/Só o mestre/);
    expect(await as(db, ana, () => one(db, "select public.clear_map_structure($1) as n", [scene]))).toEqual({ n: 5 });
    expect(await one(db, "select count(*)::int as n from public.map_walls where scene_id = $1", [scene])).toEqual({ n: 0 });
    expect(await one(db, "select count(*)::int as n from public.map_tokens where scene_id = $1", [scene])).toEqual({ n: 1 });
  });

  it("paredes e luzes vão ao tempo real; ninguém escreve direto nas tabelas", async () => {
    const pub = await all<{ tablename: string }>(db, "select tablename from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public'");
    expect(pub.map((r) => r.tablename)).toEqual(expect.arrayContaining(["map_walls", "map_lights"]));
    const scene = (await one<{ id: string }>(db, "select id from public.map_scenes where campaign_id = $1 limit 1", [campaign])).id;
    await expect(as(db, ana, () => db.query("insert into public.map_walls (campaign_id, scene_id, kind, points) values ($1, $2, 'parede', '[[0,0],[1,1]]')", [campaign, scene]))).rejects.toThrow(
      /permission denied/,
    );
  });
});
