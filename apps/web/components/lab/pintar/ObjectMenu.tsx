"use client";

// O menu do objeto: abre com o clique direito em cima dele, em volta do ponteiro (menu radial). Mostra os estados da
// peça (a fogueira acesa, apagada, com fogo mágico) e as ações. Fecha com Esc, clicando fora ou escolhendo algo.

import { useEffect, useRef } from "react";
import styles from "./pintar.module.sass";

export interface MenuItem {
  id: string;
  label: string;
  /** Só nos estados: se é o atual (fica marcado). Nas ações, sem. */
  active?: boolean;
  danger?: boolean;
  onSelect: () => void;
}

/** Distância dos botões até o centro, em pixels. */
const RADIUS = 96;

export function ObjectMenu({ x, y, title, items, onClose }: { x: number; y: number; title: string; items: MenuItem[]; onClose: () => void }) {
  const first = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    first.current?.focus();
    const key = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [onClose]);
  // Perto da borda da tela, o círculo entra um pouco para caber inteiro.
  const cx = Math.min(Math.max(x, RADIUS + 90), window.innerWidth - RADIUS - 90);
  const cy = Math.min(Math.max(y, RADIUS + 30), window.innerHeight - RADIUS - 30);
  return (
    <div className={styles.menuBackdrop} onPointerDown={onClose} onContextMenu={(e) => e.preventDefault()}>
      <div className={styles.radial} style={{ left: cx, top: cy }} role="menu" aria-label={title} onPointerDown={(e) => e.stopPropagation()}>
        <span className={styles.radialTitle}>{title}</span>
        {items.map((it, i) => {
          // Os botões em volta, começando em cima e indo no sentido do relógio.
          const a = -Math.PI / 2 + (i / items.length) * Math.PI * 2;
          return (
            <button
              key={it.id}
              ref={i === 0 ? first : undefined}
              type="button"
              role={it.active === undefined ? "menuitem" : "menuitemradio"}
              aria-checked={it.active}
              className={styles.radialItem}
              data-danger={it.danger || undefined}
              style={{ left: Math.cos(a) * RADIUS, top: Math.sin(a) * RADIUS }}
              onClick={() => {
                it.onSelect();
                onClose();
              }}
            >
              {it.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
