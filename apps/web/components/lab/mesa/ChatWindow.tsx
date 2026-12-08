"use client";

import type { LabRole } from "./data";
import { ChatPanel } from "./parts";
import { useLab } from "./store";
import styles from "./lab.module.sass";

/** O chat do protótipo numa janela à parte: a mesa fica com a tela toda, e as duas continuam sincronizadas. */
export function ChatWindow({ role, me }: { role: LabRole; me: string }) {
  const s = useLab();
  return (
    <div className={styles.chatWindow}>
      <ChatPanel state={s} viewer={{ role, me: role === "jogador" ? me : null }} />
    </div>
  );
}
