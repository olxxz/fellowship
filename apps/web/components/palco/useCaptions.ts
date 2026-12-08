"use client";

import { hideSpoilers } from "@fellowship/core";
import type { Character, RollPayload } from "@fellowship/db";
import { useState, type RefObject } from "react";
import type { DiceStageHandle } from "@/components/campaign/mesa/DiceStage";
import { useMesaFeed } from "@/components/campaign/mesa/useMesaFeed";
import type { ChatAuthor } from "@/lib/chat/source";

/**
 * Uma legenda no palco. "fala": alguém (ou um personagem) disse algo no Ingame. "narracao": o mestre escreveu sem
 * falar como personagem, e isso aparece grande, como legenda de cinema. "rolagem": o resultado, depois que os
 * dados param de rolar.
 */
export interface Caption {
  id: string;
  kind: "fala" | "narracao" | "rolagem";
  name: string;
  color: string;
  text: string;
}

/** Quanto tempo cada legenda fica (a animação do .sass some junto: mude os dois). */
export const CAPTION_MS = { fala: 7000, rolagem: 7000, narracao: 10000 } as const;
const MAX_CAPTIONS = 3;
const MAX_TEXT = 220;

/**
 * Ouve o Ingame e transforma cada mensagem nova em legenda; as rolagens também caem como dados 3D (para todos).
 * `paused`: o chat está aberto ao lado, então as falas não viram legenda (a narração e os dados continuam).
 */
export function useCaptions(opts: {
  channelId: string | undefined;
  authors: Record<string, ChatAuthor>;
  characters: Character[];
  masterIds: Set<string>;
  fallbackColor: string;
  dice: RefObject<DiceStageHandle | null>;
  paused: boolean;
}) {
  const [captions, setCaptions] = useState<Caption[]>([]);

  const push = (c: Caption) => {
    setCaptions((all) => [...all.filter((x) => x.id !== c.id), c].slice(-MAX_CAPTIONS));
    setTimeout(() => setCaptions((all) => all.filter((x) => x.id !== c.id)), CAPTION_MS[c.kind]);
  };

  // useMesaFeed chama sempre a versão mais nova desta função: `opts` aqui é o de agora.
  useMesaFeed(opts.channelId, (m) => {
    const { authors, characters, masterIds, fallbackColor, dice, paused } = opts;
    const author = authors[m.author_id];
    if (m.kind === "rolagem") {
      try {
        const roll = JSON.parse(m.content) as RollPayload;
        const name = roll.character?.name ?? author?.display_name ?? "Alguém";
        const color = roll.character?.color ?? author?.color ?? fallbackColor;
        // O total só aparece quando os dados param (antes estragava a surpresa).
        const landed = dice.current?.show(roll, color, name, m.author_id);
        const reveal = () => push({ id: m.id, kind: "rolagem", name, color, text: `${roll.label ?? roll.formula}: ${roll.total}` });
        if (landed) void landed.then(reveal);
        else reveal();
      } catch {
        // Rolagem oculta para quem não pode ver: o servidor nem manda o conteúdo.
      }
      return;
    }
    if (m.kind !== "texto" || !m.content) return;
    const character = m.character_id ? characters.find((c) => c.id === m.character_id) : undefined;
    const narration = !character && masterIds.has(m.author_id);
    if (paused && !narration) return;
    const text = hideSpoilers(m.content);
    push({
      id: m.id,
      kind: narration ? "narracao" : "fala",
      name: character?.name ?? author?.display_name ?? "Alguém",
      color: character?.color ?? author?.color ?? fallbackColor,
      text: text.length > MAX_TEXT ? `${text.slice(0, MAX_TEXT)}…` : text,
    });
  });

  return captions;
}
