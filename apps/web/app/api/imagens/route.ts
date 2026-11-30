// Busca de imagens livres feita pelo servidor: o navegador não depende de CORS nem de bloqueios.
// 1º Openverse (com chave, se configurada: sem ela, o Openverse recusa pedidos vindos de servidores na nuvem com 401).
// Sem resultado ou com erro, cai para o Wikimedia Commons, que não pede chave. Devolve miniatura e créditos.
import { requireAccount } from "@/lib/app/queries";

export const dynamic = "force-dynamic";

interface Result {
  id: string;
  thumb: string;
  credit: string;
  title: string;
}

const UA = "Fellowship/1.0 (app de RPG de mesa)";
let token: { value: string; until: number } | null = null;

/** Token do Openverse (client credentials), guardado até perto de vencer. Sem OPENVERSE_CLIENT_ID/SECRET, sem token. */
async function openverseToken(): Promise<string | null> {
  const id = process.env.OPENVERSE_CLIENT_ID;
  const secret = process.env.OPENVERSE_CLIENT_SECRET;
  if (!id || !secret) return null;
  if (token && token.until > Date.now()) return token.value;
  const res = await fetch("https://api.openverse.org/v1/auth_tokens/token/", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", "User-Agent": UA },
    body: new URLSearchParams({ grant_type: "client_credentials", client_id: id, client_secret: secret }),
    cache: "no-store",
  });
  if (!res.ok) return null;
  const data = (await res.json()) as { access_token?: string; expires_in?: number };
  if (!data.access_token) return null;
  token = { value: data.access_token, until: Date.now() + Math.max(60, (data.expires_in ?? 3600) - 120) * 1000 };
  return token.value;
}

async function openverse(q: string): Promise<Result[]> {
  const bearer = await openverseToken();
  const res = await fetch(`https://api.openverse.org/v1/images/?q=${encodeURIComponent(q)}&page_size=24&mature=false`, {
    headers: { "User-Agent": UA, ...(bearer ? { Authorization: `Bearer ${bearer}` } : {}) },
    next: { revalidate: 3600 },
  });
  if (!res.ok) throw new Error(`Openverse ${res.status}`);
  const data = (await res.json()) as { results?: Array<{ id: string; title?: string; creator?: string; license: string; license_version?: string }> };
  return (data.results ?? []).map((r) => ({
    id: r.id,
    thumb: `https://api.openverse.org/v1/images/${r.id}/thumb/`,
    credit: `${r.title || "Sem título"}${r.creator ? ` — ${r.creator}` : ""} (CC ${r.license.toUpperCase()}${r.license_version ? ` ${r.license_version}` : ""}, via Openverse)`,
    title: r.title ?? "",
  }));
}

const stripTags = (s: string | undefined) => (s ?? "").replace(/<[^>]*>/g, "").replace(/\s+/g, " ").trim();

async function commons(q: string): Promise<Result[]> {
  const url = new URL("https://commons.wikimedia.org/w/api.php");
  for (const [k, v] of Object.entries({
    action: "query",
    format: "json",
    formatversion: "2",
    origin: "*",
    generator: "search",
    gsrnamespace: "6",
    gsrsearch: `${q} filetype:bitmap`,
    gsrlimit: "24",
    prop: "imageinfo",
    iiprop: "url|extmetadata",
    iiurlwidth: "480",
  }))
    url.searchParams.set(k, v);
  const res = await fetch(url, { headers: { "User-Agent": UA }, next: { revalidate: 3600 } });
  if (!res.ok) throw new Error(`Commons ${res.status}`);
  type Page = { pageid: number; title: string; imageinfo?: Array<{ thumburl?: string; extmetadata?: Record<string, { value?: string }> }> };
  const data = (await res.json()) as { query?: { pages?: Page[] } };
  return (data.query?.pages ?? [])
    .filter((p) => p.imageinfo?.[0]?.thumburl)
    .map((p) => {
      const info = p.imageinfo![0]!;
      const meta = info.extmetadata ?? {};
      const title = stripTags(meta.ObjectName?.value) || p.title.replace(/^File:/, "").replace(/\.[a-z0-9]+$/i, "");
      const artist = stripTags(meta.Artist?.value);
      const license = stripTags(meta.LicenseShortName?.value) || "licença livre";
      return { id: `commons-${p.pageid}`, thumb: info.thumburl!, credit: `${title}${artist ? ` — ${artist}` : ""} (${license}, via Wikimedia Commons)`, title };
    });
}

export async function GET(request: Request) {
  await requireAccount();
  const q = new URL(request.url).searchParams.get("q")?.trim().slice(0, 80);
  if (!q) return Response.json({ results: [] });
  let results: Result[] = [];
  try {
    results = await openverse(q);
  } catch {
    // segue para o Commons
  }
  if (!results.length) {
    try {
      results = await commons(q);
    } catch {
      return Response.json({ error: "Não foi possível buscar imagens agora (Openverse e Wikimedia Commons fora do ar)." }, { status: 502 });
    }
  }
  return Response.json({ results });
}
