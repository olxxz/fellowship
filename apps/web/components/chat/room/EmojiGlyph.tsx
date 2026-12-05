"use client";

import type { SpaceEmoji } from "@fellowship/db";
import { EMOJI_NAME } from "@/lib/chat/space-emojis";
import styles from "./ChatRoom.module.sass";

/** Um emoji: o do sistema como texto, ou `:nome:` do Cenário como imagem (sem o emoji, fica o texto). */
export function EmojiGlyph({ value, emojis }: { value: string; emojis: SpaceEmoji[] }) {
  const name = value.match(EMOJI_NAME)?.[1];
  const found = name ? emojis.find((e) => e.name === name) : undefined;
  if (!found) return <>{value}</>;
  // eslint-disable-next-line @next/next/no-img-element -- imagem pequena de URL pública, sem otimização
  return <img className={styles.customEmoji} src={found.url} alt={value} title={value} loading="lazy" draggable={false} />;
}
