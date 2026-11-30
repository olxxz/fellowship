// Busca de imagens livres (Openverse) feita pelo servidor: o navegador não depende de CORS nem de bloqueios.
// Devolve só o necessário: miniatura (pelo próprio Openverse) e os créditos.
import { requireAccount } from "@/lib/app/queries";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  await requireAccount();
  const q = new URL(request.url).searchParams.get("q")?.trim().slice(0, 80);
  if (!q) return Response.json({ results: [] });
  try {
    const res = await fetch(`https://api.openverse.org/v1/images/?q=${encodeURIComponent(q)}&page_size=24&mature=false`, {
      headers: { "User-Agent": "Fellowship/1.0 (app de RPG)" },
      next: { revalidate: 3600 },
    });
    if (!res.ok) return Response.json({ error: `Openverse respondeu ${res.status}.` }, { status: 502 });
    const data = (await res.json()) as { results?: Array<{ id: string; title?: string; creator?: string; license: string; license_version?: string }> };
    return Response.json({
      results: (data.results ?? []).map((r) => ({
        id: r.id,
        thumb: `https://api.openverse.org/v1/images/${r.id}/thumb/`,
        credit: `${r.title || "Sem título"}${r.creator ? ` — ${r.creator}` : ""} (CC ${r.license.toUpperCase()}${r.license_version ? ` ${r.license_version}` : ""}, via Openverse)`,
        title: r.title ?? "",
      })),
    });
  } catch {
    return Response.json({ error: "Não foi possível falar com o Openverse." }, { status: 502 });
  }
}
