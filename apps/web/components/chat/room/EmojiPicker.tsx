"use client";

import { Icon, Popover } from "@fellowship/ui";
import { useParams } from "next/navigation";
import { EMOJI_GROUPS } from "@/lib/chat/emoji";
import { useSpaceEmojis } from "@/lib/chat/space-emojis";
import styles from "./ChatRoom.module.sass";

/** Seletor de emoji num popover. `trigger` é o conteúdo do botão (ícone ou rótulo). */
export function EmojiPicker({ onPick, label, className, side = "top" }: { onPick: (emoji: string) => void; label: string; className?: string; side?: "top" | "bottom" }) {
  // Os do Cenário primeiro (nas conversas diretas não há Cenário: só os do sistema).
  const { space } = useParams<{ space?: string }>();
  const own = useSpaceEmojis(space);
  return (
    <Popover.Root>
      <Popover.Trigger className={className ?? styles.toolButton} aria-label={label} title={label}>
        <Icon name="smile" size={18} />
      </Popover.Trigger>
      <Popover.Popup side={side} align="end">
        <div className={styles.emojiPanel}>
          {own.length > 0 && (
            <section>
              <h4 className={styles.emojiGroup}>Do Cenário</h4>
              <div className={styles.emojiGrid}>
                {own.map((e) => (
                  <Popover.Close key={e.id} className={styles.emojiCell} onClick={() => onPick(`:${e.name}:`)} aria-label={`:${e.name}:`} title={`:${e.name}:`}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img className={styles.customEmoji} src={e.url} alt="" loading="lazy" draggable={false} />
                  </Popover.Close>
                ))}
              </div>
            </section>
          )}
          {EMOJI_GROUPS.map((g) => (
            <section key={g.name}>
              <h4 className={styles.emojiGroup}>{g.name}</h4>
              <div className={styles.emojiGrid}>
                {g.emojis.map((e) => (
                  <Popover.Close key={e} className={styles.emojiCell} onClick={() => onPick(e)} aria-label={e}>
                    {e}
                  </Popover.Close>
                ))}
              </div>
            </section>
          ))}
        </div>
      </Popover.Popup>
    </Popover.Root>
  );
}
