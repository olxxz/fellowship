"use client";

// DESLIGADO DA MESA (dezembro de 2026): o chat flutuante por cima do mapa. Funciona, mas nada o usa: no mapa o
// chat voltou a ser a coluna ao lado. Para religar no MesaRoom: guardar as mensagens num estado `FeedMsg[]`
// (ingame e outgame, com `useMesaFeed`) e pôr `<MesaFeed messages={…} open={chatOpen} …/>` dentro do palco do mapa.

import { EmojiText } from "@/components/chat/room/EmojiGlyph";
import { hideSpoilers } from "@fellowship/core";
import type { Character, RollPayload } from "@fellowship/db";
import { rollResultText } from "@/lib/chat/roll";
import { Avatar, cx, playerColorStyle } from "@fellowship/ui";
import { useEffect, useRef, useState } from "react";
import type { ChatMsg } from "@/lib/chat/source";
import styles from "./Mesa.module.sass";

export interface FeedMsg extends ChatMsg {
  scope: "ingame" | "outgame";
  /** Quando chegou nesta tela (as falas novas somem sozinhas com o histórico fechado). */
  arrived: number;
}

type Who = { name: string; avatar?: string | null; color: string };

/**
 * Chat da Mesa sobre o mapa: só as mensagens, sem painel, sem abas e sem campo de escrever.
 * Ingame e outgame juntos. No ingame quem fala é o personagem (nome, retrato e cor dele); no outgame, a pessoa.
 * Com o histórico fechado, só as falas novas aparecem e somem depois de alguns segundos; aberto (C), mostra tudo.
 */
export function MesaFeed({
  messages,
  open,
  profiles,
  characters,
  masterIds,
  narratorColor,
}: {
  messages: FeedMsg[];
  open: boolean;
  profiles: Record<string, { display_name: string; avatar_url: string | null; color: string }>;
  characters: Character[];
  masterIds: Set<string>;
  narratorColor: string;
}) {
  const list = useRef<HTMLOListElement>(null);
  const [now, setNow] = useState(() => Date.now());
  // Relógio para as falas novas sumirem (só enquanto há alguma recente).
  const recent = messages.some((m) => now - m.arrived < 9000);
  useEffect(() => {
    if (open || !recent) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [open, recent]);

  const visible = open ? messages.slice(-80) : messages.filter((m) => now - m.arrived < 9000).slice(-6);

  useEffect(() => {
    list.current?.scrollTo({ top: list.current.scrollHeight });
  }, [visible.length, open]);

  const byChar = new Map(characters.map((c) => [c.id, c]));
  const pcOf = (userId: string) => characters.find((c) => c.kind === "pc" && c.owner_id === userId);

  function who(m: FeedMsg): Who {
    const p = profiles[m.author_id];
    // Rolagem feita com um personagem (mesmo antigas, sem character_id): o personagem rolou.
    if (m.kind === "rolagem" && !m.character_id) {
      try {
        const r = JSON.parse(m.content) as RollPayload;
        if (r.character) return { name: r.character.name, avatar: byChar.get(r.character.id)?.portrait_url ?? r.character.portrait_url, color: r.character.color };
      } catch {
        // sem dados: segue abaixo
      }
    }
    if (m.scope === "outgame") return { name: p?.display_name ?? "Alguém", avatar: p?.avatar_url, color: p?.color ?? "#9b9ba5" };
    const c = (m.character_id && byChar.get(m.character_id)) || (!masterIds.has(m.author_id) ? pcOf(m.author_id) : undefined);
    if (c) return { name: c.name, avatar: c.portrait_url, color: c.color };
    if (masterIds.has(m.author_id)) return { name: "Narrador", avatar: null, color: narratorColor };
    return { name: p?.display_name ?? "Alguém", avatar: p?.avatar_url, color: p?.color ?? "#9b9ba5" };
  }

  function text(m: FeedMsg) {
    if (m.kind === "rolagem") {
      try {
        const r = JSON.parse(m.content) as RollPayload;
        return m.visibility === "mestre" ? `rolou ${r.formula} em segredo: ${rollResultText(r)}` : `rolou ${r.label ?? r.formula}: ${rollResultText(r)}`;
      } catch {
        return null;
      }
    }
    if (m.kind === "figurinha") return "mandou uma figurinha";
    return hideSpoilers(m.content) || (m.attachments.length ? "mandou um anexo" : null);
  }

  if (!visible.length) return null;
  return (
    <ol ref={list} className={cx(styles.feed, open && styles.feedOpen)} aria-live="polite" aria-label="Chat da Mesa" data-peca="chat" data-peca-nome="Chat">
      {visible.map((m) => {
        const t = text(m);
        if (!t) return null;
        const w = who(m);
        const fading = !open && now - m.arrived > 7000;
        return (
          <li
            key={m.id}
            className={cx(styles.feedItem, m.scope === "outgame" && styles.feedOut, m.kind === "rolagem" && styles.feedRoll)}
            style={playerColorStyle(w.color)}
            data-leaving={fading ? "" : undefined}
          >
            <Avatar name={w.name} src={w.avatar ?? undefined} color={w.color} size={32} />
            <span className={styles.feedBody}>
              <span className={styles.feedName}>{w.name}</span>
              <span className={styles.feedText}>
                {m.whisper_to && <span className={styles.feedWhisper}>sussurro{profiles[m.whisper_to] ? ` para ${profiles[m.whisper_to]!.display_name}` : ""}: </span>}
                <EmojiText text={t} />
              </span>
            </span>
          </li>
        );
      })}
    </ol>
  );
}
