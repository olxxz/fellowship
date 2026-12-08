"use client";

import { toast } from "@fellowship/ui";
import type { CardRoll } from "@/lib/mesa/actor";

/** Um pedido de rolagem na mesa. O servidor sorteia (ninguém rola no navegador) e manda para o chat Ingame. */
export interface RollRequest {
  formula: string;
  /** O nome da rolagem no chat ("Ataque", "Iniciativa: Lira"). */
  label?: string;
  /** Oculta: só quem rolou e o mestre veem. */
  hidden?: boolean;
  /** Rola como este personagem (cor, nome e bônus da ficha). */
  characterId?: string | null;
  /** Rola como um token sem ficha (só o mestre): o nome e a cor que aparecem. */
  as?: { name: string; color: string };
  /** Faixas de resultado do cartão (ex.: 1 a 5 falha, 6 a 9 parcial, 10+ sucesso). */
  faixas?: CardRoll["faixas"];
}

/**
 * Rola na mesa e devolve o total (ou null, se não deu; o aviso já aparece). Os dados 3D caem para todo mundo
 * quando a mensagem chega pelo chat (useCaptions), não aqui: assim quem rola e quem assiste veem o mesmo.
 */
export async function rollOnTable(channelId: string, r: RollRequest): Promise<number | null> {
  const res = await fetch("/api/rolar", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      channelId,
      formula: r.formula,
      label: r.label,
      hidden: !!r.hidden,
      characterId: r.characterId ?? undefined,
      ...(r.as && !r.characterId ? { as: r.as } : {}),
      ...(r.faixas?.length ? { faixas: r.faixas } : {}),
    }),
  });
  const data = (await res.json().catch(() => ({}))) as { message?: { content: string }; error?: string };
  if (!res.ok || !data.message) {
    toast.error(data.error ?? "Não foi possível rolar.");
    return null;
  }
  try {
    return (JSON.parse(data.message.content) as { total: number }).total;
  } catch {
    return null;
  }
}
