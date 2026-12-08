// Leitor de mapas Universal VTT (.dd2vtt do Dungeondraft, .uvtt, .df2vtt do DungeonFog; Dungeon Alchemist e
// outros também exportam assim). O arquivo é um JSON com a imagem do mapa (em base64), o tamanho em quadrados e a
// geometria em quadrados: paredes (linhas que bloqueiam a visão), portas e luzes.
//
// Tudo sai em quadrados com (0, 0) no canto de cima à esquerda da imagem: o mesmo sistema das cenas da Mesa, então
// a imagem entra como uma peça de mapa com a largura e a altura do arquivo, e as paredes caem no lugar certo.
// Sem navegador: roda nos testes.

export type Point = [number, number];

export interface UvttWall {
  /** parede: bloqueia a visão (line_of_sight). objeto: bloqueia a visão, mas é um objeto do mapa (objects_line_of_sight). */
  kind: "parede" | "objeto";
  points: Point[];
}

export interface UvttDoor {
  /** As duas pontas da porta. */
  points: [Point, Point];
  closed: boolean;
}

export interface UvttLight {
  x: number;
  y: number;
  /** Alcance em quadrados. */
  range: number;
  /** #rrggbb */
  color: string;
  intensity: number;
}

export interface UvttMap {
  cols: number;
  rows: number;
  /** Pixels por quadrado na imagem original. */
  pixelsPerGrid: number;
  image: { bytes: Uint8Array; type: "image/png" | "image/webp" | "image/jpeg" } | null;
  walls: UvttWall[];
  doors: UvttDoor[];
  lights: UvttLight[];
}

/** Limites (os mesmos que o banco confere na importação). */
export const UVTT_LIMITS = { walls: 4000, pointsPerWall: 2000, points: 60000, doors: 1000, lights: 500, size: 2000 } as const;

export class UvttError extends Error {}

/** Extensões que a Mesa aceita como Universal VTT. */
export const UVTT_EXTENSIONS = [".dd2vtt", ".uvtt", ".df2vtt"] as const;
export const isUvttName = (name: string) => UVTT_EXTENSIONS.some((ext) => name.toLowerCase().endsWith(ext));

const round = (n: number) => Math.round(n * 1000) / 1000;
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

function point(v: unknown, origin: { x: number; y: number }): Point | null {
  if (!v || typeof v !== "object") return null;
  const x = num((v as { x?: unknown }).x);
  const y = num((v as { y?: unknown }).y);
  if (x === null || y === null) return null;
  return [round(x - origin.x), round(y - origin.y)];
}

/** Linha em pontos, sem pontos repetidos seguidos; menos de dois pontos não é linha. */
function polyline(v: unknown, origin: { x: number; y: number }): Point[] | null {
  if (!Array.isArray(v)) return null;
  const out: Point[] = [];
  for (const raw of v) {
    const p = point(raw, origin);
    if (!p) continue;
    const last = out[out.length - 1];
    if (!last || last[0] !== p[0] || last[1] !== p[1]) out.push(p);
  }
  return out.length >= 2 ? out : null;
}

/** "ffeccd8b" (alfa primeiro, como exporta o Dungeondraft) ou "eccd8b" → "#eccd8b". */
function color(v: unknown): string {
  const hex = typeof v === "string" ? v.replace(/^#/, "").toLowerCase() : "";
  if (/^[0-9a-f]{8}$/.test(hex)) return `#${hex.slice(2)}`;
  if (/^[0-9a-f]{6}$/.test(hex)) return `#${hex}`;
  return "#ffffff";
}

function decodeBase64(text: string): Uint8Array {
  const clean = text.replace(/^data:[^,]*,/, "").replace(/\s+/g, "");
  const bin = atob(clean);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

function imageType(b: Uint8Array): "image/png" | "image/webp" | "image/jpeg" | null {
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return "image/png";
  if (b[0] === 0xff && b[1] === 0xd8) return "image/jpeg";
  if (b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) return "image/webp";
  return null;
}

/**
 * Lê o texto de um arquivo Universal VTT. Erros de formato viram `UvttError` com uma mensagem para mostrar; o que
 * vier estranho dentro (um ponto sem número, uma cor esquisita) é pulado em vez de quebrar a importação.
 */
export function parseUvtt(text: string): UvttMap {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new UvttError("O arquivo não é um mapa Universal VTT (não deu para ler).");
  }
  if (!raw || typeof raw !== "object") throw new UvttError("O arquivo não é um mapa Universal VTT.");
  const f = raw as Record<string, unknown>;
  const res = f.resolution as Record<string, unknown> | undefined;
  const size = res?.map_size as { x?: unknown; y?: unknown } | undefined;
  const cols = num(size?.x);
  const rows = num(size?.y);
  if (!res || cols === null || rows === null) throw new UvttError("O arquivo não diz o tamanho do mapa (resolution.map_size).");
  if (cols <= 0 || rows <= 0 || cols > UVTT_LIMITS.size || rows > UVTT_LIMITS.size) throw new UvttError("Tamanho do mapa fora do que a Mesa aceita.");
  const originRaw = res.map_origin as { x?: unknown; y?: unknown } | undefined;
  const origin = { x: num(originRaw?.x) ?? 0, y: num(originRaw?.y) ?? 0 };
  const pixelsPerGrid = num(res.pixels_per_grid) ?? 0;

  const walls: UvttWall[] = [];
  let total = 0;
  for (const [key, kind] of [
    ["line_of_sight", "parede"],
    ["objects_line_of_sight", "objeto"],
  ] as const) {
    const list = f[key];
    if (!Array.isArray(list)) continue;
    for (const item of list) {
      const pts = polyline(item, origin);
      if (!pts) continue;
      // Linha comprida demais: corta em pedaços (o último ponto de um é o primeiro do outro).
      for (let i = 0; i < pts.length - 1; i += UVTT_LIMITS.pointsPerWall - 1) {
        const part = pts.slice(i, i + UVTT_LIMITS.pointsPerWall);
        if (part.length < 2) break;
        walls.push({ kind, points: part });
        total += part.length;
      }
    }
  }
  if (walls.length > UVTT_LIMITS.walls || total > UVTT_LIMITS.points) throw new UvttError("O mapa tem paredes demais para a Mesa.");

  const doors: UvttDoor[] = [];
  for (const p of Array.isArray(f.portals) ? f.portals : []) {
    const b = (p as { bounds?: unknown }).bounds;
    const a = Array.isArray(b) ? point(b[0], origin) : null;
    const z = Array.isArray(b) ? point(b[1], origin) : null;
    if (!a || !z || (a[0] === z[0] && a[1] === z[1])) continue;
    doors.push({ points: [a, z], closed: (p as { closed?: unknown }).closed !== false });
  }
  if (doors.length > UVTT_LIMITS.doors) throw new UvttError("O mapa tem portas demais para a Mesa.");

  const lights: UvttLight[] = [];
  for (const l of Array.isArray(f.lights) ? f.lights : []) {
    const at = point((l as { position?: unknown }).position, origin);
    const range = num((l as { range?: unknown }).range);
    if (!at || range === null || range <= 0) continue;
    lights.push({
      x: at[0],
      y: at[1],
      range: round(Math.min(range, 500)),
      color: color((l as { color?: unknown }).color),
      intensity: round(Math.max(0, Math.min(10, num((l as { intensity?: unknown }).intensity) ?? 1))),
    });
  }
  if (lights.length > UVTT_LIMITS.lights) throw new UvttError("O mapa tem luzes demais para a Mesa.");

  let image: UvttMap["image"] = null;
  if (typeof f.image === "string" && f.image.length > 0) {
    let bytes: Uint8Array;
    try {
      bytes = decodeBase64(f.image);
    } catch {
      throw new UvttError("A imagem dentro do arquivo está corrompida.");
    }
    const type = imageType(bytes);
    if (!type) throw new UvttError("A imagem dentro do arquivo não é PNG, WebP nem JPEG.");
    image = { bytes, type };
  }

  return { cols: round(cols), rows: round(rows), pixelsPerGrid, image, walls, doors, lights };
}

/** Nome da cena a partir do nome do arquivo ("taverna-do-grifo.dd2vtt" → "Taverna do grifo"). */
export function sceneNameFromFile(name: string) {
  const base = name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim();
  const text = base ? base.charAt(0).toUpperCase() + base.slice(1) : "Mapa importado";
  return text.slice(0, 60);
}
