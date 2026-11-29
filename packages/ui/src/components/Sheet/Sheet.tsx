"use client";

import { Dialog } from "@base-ui/react/dialog";
import { useRef, useState, type ReactNode } from "react";
import { IconButton } from "../Button/Button";
import styles from "./Sheet.module.sass";

export interface SheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  /** Botões extras no cabeçalho (ex.: fixar na mesa). */
  actions?: ReactNode;
  /** Se informado, dá para arrastar a borda esquerda para alargar; a largura fica salva com esta chave. */
  resizeKey?: string;
  children: ReactNode;
}

const MIN_W = 340;

function readWidth(key?: string) {
  if (!key) return null;
  try {
    const v = Number(localStorage.getItem(`sheet:${key}`));
    return v >= MIN_W ? v : null;
  } catch {
    return null;
  }
}

/** Painel que entra pela direita (desktop) ou sobe do rodapé (celular). Usado para a ficha. Base UI Dialog. */
export function Sheet({ open, onOpenChange, title, description, actions, resizeKey, children }: SheetProps) {
  const [width, setWidth] = useState<number | null>(null);
  const drag = useRef<{ x: number; w: number } | null>(null);

  // Ao abrir, volta à largura salva (ajuste de estado no render, sem efeito).
  const [wasOpen, setWasOpen] = useState(false);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open && typeof window !== "undefined") setWidth(readWidth(resizeKey));
  }

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Backdrop className={styles.backdrop} />
        <Dialog.Popup className={styles.popup} style={width ? { ["--sheet-w" as string]: `${width}px` } : undefined}>
          {resizeKey && (
            <div
              className={styles.resize}
              role="separator"
              aria-orientation="vertical"
              aria-label="Arraste para mudar a largura"
              title="Arraste para mudar a largura"
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture(e.pointerId);
                drag.current = { x: e.clientX, w: e.currentTarget.parentElement!.offsetWidth };
              }}
              onPointerMove={(e) => {
                if (!drag.current) return;
                setWidth(Math.min(window.innerWidth - 80, Math.max(MIN_W, drag.current.w + drag.current.x - e.clientX)));
              }}
              onPointerUp={() => {
                drag.current = null;
                try {
                  if (width) localStorage.setItem(`sheet:${resizeKey}`, String(Math.round(width)));
                } catch {
                  // sem armazenamento: a largura vale só agora
                }
              }}
            />
          )}
          <div className={styles.header}>
            <div className={styles.titles}>
              <Dialog.Title className={styles.title}>{title}</Dialog.Title>
              {description && <Dialog.Description className={styles.description}>{description}</Dialog.Description>}
            </div>
            {actions}
            <Dialog.Close render={<IconButton icon="close" label="Fechar" />} />
          </div>
          <div className={styles.body}>{children}</div>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
