import { beforeAll, describe, expect, it } from "vitest";
import { as, createTestDb, createUser, type Db } from "./harness";

const one = async <T>(db: Db, sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows[0]!;

describe("mapas pintados: tipo mapa no compêndio e os arquivos do editor", () => {
  let db: Db;
  let ana: string; // dona do Cenário (cuida do compêndio)
  let bruno: string; // membro comum
  let space: string;

  const saveMap = (u: string) =>
    as(db, u, async () =>
      (
        await one<{ id: string }>(
          db,
          "select public.save_compendium_entry(null, $1, null, 'mapa', 'Vila do Vau', '', '', 'https://exemplo.com/vila.webp', null, null, null, $2::jsonb, '{}', false) as id",
          [space, JSON.stringify({ cols: 16, rows: 12, source: `m/${space}/abc/vila.json.gz`, walls: [], lights: [] })],
        )
      ).id,
    );
  const canRead = (u: string, name: string) => one<{ ok: boolean }>(db, "select private.can_read_attachment($1, $2) as ok", [name, u]).then((r) => r.ok);
  const canWrite = (u: string, name: string) => one<{ ok: boolean }>(db, "select private.can_write_attachment($1, $2) as ok", [name, u]).then((r) => r.ok);

  beforeAll(async () => {
    db = await createTestDb();
    ana = await createUser(db, "Ana");
    bruno = await createUser(db, "Bruno");
    space = await as(db, ana, async () => (await one<{ id: string }>(db, "select public.create_space('Vel') as id")).id);
    const code = await as(db, ana, async () => (await one<{ c: string }>(db, "select public.create_invite($1) as c", [space])).c);
    await as(db, bruno, () => db.query("select public.accept_invite($1)", [code]));
  });

  it("quem cuida do compêndio salva um mapa como entrada do tipo mapa", async () => {
    const id = await saveMap(ana);
    expect(await one(db, "select kind, name, data->>'cols' as cols from public.compendium_entries where id = $1", [id])).toEqual({ kind: "mapa", name: "Vila do Vau", cols: "16" });
    await expect(saveMap(bruno)).rejects.toThrow(/não cuida/);
  });

  it("o arquivo do editor (anexos/m/<cenário>/…) é de quem cuida do compêndio", async () => {
    const path = `m/${space}/abc/vila.json.gz`;
    expect(await canWrite(ana, path)).toBe(true);
    expect(await canRead(ana, path)).toBe(true);
    expect(await canWrite(bruno, path)).toBe(false);
    expect(await canRead(bruno, path)).toBe(false);
    // Caminho torto não quebra a regra.
    expect(await canRead(ana, "m/nao-e-uuid/x")).toBe(false);
  });
});
