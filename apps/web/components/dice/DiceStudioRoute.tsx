"use client";

import { useSearchParams } from "next/navigation";
import { DiceStudio } from "./DiceStudio";

/** Lê ?campanha=&nome= no navegador (a página também sai no export estático, que não tem servidor). */
export function DiceStudioRoute() {
  const q = useSearchParams();
  const id = q.get("campanha");
  const campaign = id && /^[0-9a-f-]{36}$/i.test(id) ? { id, name: (q.get("nome") ?? "").slice(0, 60) || "desta mesa" } : undefined;
  return <DiceStudio key={campaign?.id ?? "geral"} campaign={campaign} />;
}
