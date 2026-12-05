"use client";

import type { SpaceEmoji } from "@fellowship/db";
import { useParams } from "next/navigation";
import { EMOJI_NAME, useSpaceEmojis } from "@/lib/chat/space-emojis";
import styles from "./ChatRoom.module.sass";

/** Um emoji: o do sistema como texto, ou `:nome:` do Cenário como imagem (sem o emoji, fica o texto). */
export function EmojiGlyph({ value, emojis }: { value: string; emojis: SpaceEmoji[] }) {
  const name = value.match(EMOJI_NAME)?.[1];
  const found = name ? emojis.find((e) => e.name === name) : undefined;
  if (!found) return <>{value}</>;
  // eslint-disable-next-line @next/next/no-img-element -- imagem pequena de URL pública, sem otimização
  return <img className={styles.customEmoji} src={found.url} alt={value} title={value} loading="lazy" draggable={false} />;
}

const EMOJI_IN_TEXT = /((?<![\w:]):[a-z0-9_]{2,32}:(?![\w:]))/g;

/** Texto curto (feed e balões da Mesa) com os emojis do Cenário no lugar de `:nome:`. */
export function EmojiText({ text }: { text: string }) {
  const { space } = useParams<{ space?: string }>();
  const emojis = useSpaceEmojis(/:[a-z0-9_]{2,32}:/.test(text) ? space : undefined);
  if (!emojis.length) return <>{text}</>;
  return (
    <>
      {text.split(EMOJI_IN_TEXT).map((part, i) => (i % 2 === 1 ? <EmojiGlyph key={i} value={part} emojis={emojis} /> : part))}
    </>
  );
}
