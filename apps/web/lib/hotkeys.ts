"use client";

import { useEffect, useRef } from "react";

/** Digitando num campo (ou editor): atalhos de uma tecla não disparam. */
export function isTyping(e: KeyboardEvent) {
  const t = e.target as HTMLElement | null;
  if (!t) return false;
  return t.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName);
}

/** Algum diálogo/menu aberto: atalhos de uma tecla não disparam (o diálogo cuida das próprias teclas). */
// Avisos (toasts) também têm role="dialog", mas não bloqueiam atalhos (antes o M travava enquanto o aviso estava na tela).
const overlayOpen = () => [...document.querySelectorAll('[role="dialog"], [role="menu"], [role="listbox"]')].some((el) => !el.closest("[data-toast]"));

/**
 * Atalho de teclado. `combo`: "mod+k" (Ctrl no Windows/Linux, ⌘ no Mac), "alt+arrowdown", "m", "mod+/".
 * Teclas sem modificador não disparam digitando nem com diálogo aberto.
 */
export function useHotkey(combo: string | string[], handler: (e: KeyboardEvent) => void, enabled = true) {
  const ref = useRef(handler);
  useEffect(() => {
    ref.current = handler;
  });
  useEffect(() => {
    if (!enabled) return;
    const combos = (Array.isArray(combo) ? combo : [combo]).map((c) => c.toLowerCase().split("+"));
    const onKey = (e: KeyboardEvent) => {
      for (const parts of combos) {
        const key = parts[parts.length - 1]!;
        const mod = parts.includes("mod");
        const alt = parts.includes("alt");
        const shift = parts.includes("shift");
        if (e.key.toLowerCase() !== key) continue;
        if (mod !== (e.metaKey || e.ctrlKey) || alt !== e.altKey || shift !== e.shiftKey) continue;
        if (!mod && !alt && (isTyping(e) || overlayOpen())) continue;
        e.preventDefault();
        ref.current(e);
        return;
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [combo, enabled]);
}

/** Como mostrar a tecla "mod" para a pessoa (⌘ no Mac, Ctrl no resto). */
export const modLabel = () => (typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent) ? "⌘" : "Ctrl");
