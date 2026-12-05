"use client";

import { Icon } from "@fellowship/ui";
import { useState, type ReactNode } from "react";
import styles from "./Sheet.module.sass";

// Peças da ficha: tudo edita no lugar (sem botão de salvar; a ficha salva sozinha).

export function Section({ title, children, actions }: { title: string; children: ReactNode; actions?: ReactNode }) {
  const [open, setOpen] = useState(true);
  return (
    <section className={styles.section}>
      <header className={styles.sectionHead}>
        <button type="button" className={styles.sectionToggle} aria-expanded={open} onClick={() => setOpen(!open)}>
          <Icon name="chevronDown" size={14} className={open ? undefined : styles.closed} />
          {title}
        </button>
        {actions}
      </header>
      {open && <div className={styles.sectionBody}>{children}</div>}
    </section>
  );
}

/** Botão de rolar ao lado de um valor da ficha. */
export function RollButton({ label, onRoll }: { label: string; onRoll?: () => void }) {
  if (!onRoll) return null;
  return (
    <button type="button" className={styles.rollButton} aria-label={`Rolar ${label}`} title={`Rolar ${label}`} onClick={onRoll}>
      <Icon name="dice" size={16} />
    </button>
  );
}
