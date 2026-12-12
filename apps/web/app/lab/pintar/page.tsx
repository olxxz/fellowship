import { redirect } from "next/navigation";

// O editor de mapas saiu do laboratório e foi para a Forja (/forja/mapa). O endereço antigo continua valendo
// (com o ?mapa=<id> dos links do compêndio).
export default async function LabPintarPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const mapa = (await searchParams).mapa;
  redirect(typeof mapa === "string" ? `/forja/mapa?mapa=${encodeURIComponent(mapa)}` : "/forja/mapa");
}
