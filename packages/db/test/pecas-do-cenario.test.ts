import { beforeAll, describe, expect, it } from "vitest";
import { as, createTestDb, createUser, type Db } from "./harness";

const one = async <T>(db: Db, sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows[0]!;
const all = async <T>(db: Db, sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows;

describe("peças do Cenário (Forja: seus arquivos)", () => {
  let db: Db;
  let ana: string; // dona do Cenário
  let bruno: string; // membro
  let carla: string; // de fora
  let space: string;

  const data = (states: unknown[] = [{ id: "padrao", label: "Baú", url: "https://exemplo.com/bau.webp" }]) => JSON.stringify({ height: 0.6, volumes: [], states });
  const save = (u: string, id: string | null, d = data()) =>
    as(db, u, async () => (await one<{ id: string }>(db, "select public.save_map_piece($1, $2, 'Baú do pirata', 'objeto', 1.2, $3::jsonb) as id", [id, space, d])).id);

  beforeAll(async () => {
    db = await createTestDb();
    ana = await createUser(db, "Ana");
    bruno = await createUser(db, "Bruno");
    carla = await createUser(db, "Carla");
    space = await as(db, ana, async () => (await one<{ id: string }>(db, "select public.create_space('Vel') as id")).id);
    const code = await as(db, ana, async () => (await one<{ c: string }>(db, "select public.create_invite($1) as c", [space])).c);
    await as(db, bruno, () => db.query("select public.accept_invite($1)", [code]));
  });

  it("quem cuida do compêndio cria e atualiza; os membros veem; os de fora, não", async () => {
    const id = await save(ana, null);
    await save(ana, id, data([{ id: "fechado", label: "Fechado", url: "https://exemplo.com/a.webp" }, { id: "aberto", label: "Aberto", url: "https://exemplo.com/b.webp" }]));
    const rows = await as(db, bruno, () => all<{ name: string; n: number }>(db, "select name, jsonb_array_length(data->'states') as n from public.map_pieces"));
    expect(rows).toEqual([{ name: "Baú do pirata", n: 2 }]);
    expect(await as(db, carla, () => all(db, "select id from public.map_pieces"))).toEqual([]);
    await expect(save(bruno, null)).rejects.toThrow(/Só quem cuida/);
  });

  it("recusa peça sem imagem e quem não cuida não apaga", async () => {
    await expect(save(ana, null, data([]))).rejects.toThrow(/1 a 12 estados/);
    await expect(save(ana, null, data([{ id: "x", label: "X", url: "javascript:alert(1)" }]))).rejects.toThrow(/1 a 12 estados/);
    const id = await save(ana, null);
    await expect(as(db, bruno, () => db.query("select public.delete_map_piece($1)", [id]))).rejects.toThrow(/apaga peças/);
    await as(db, ana, () => db.query("select public.delete_map_piece($1)", [id]));
    expect(await as(db, ana, () => all(db, "select id from public.map_pieces where id = $1", [id]))).toEqual([]);
  });
});
