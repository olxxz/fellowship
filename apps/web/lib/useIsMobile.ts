"use client";

import { useSyncExternalStore } from "react";

/** Celular: até 767px, ou deitado (pouca altura, tela de toque). Igual ao mixin `mobile` do SASS. */
export const MOBILE_QUERY = "(max-width: 767px), (max-height: 500px) and (orientation: landscape) and (pointer: coarse)";
const QUERY = MOBILE_QUERY;

function subscribe(callback: () => void) {
  const media = window.matchMedia(QUERY);
  media.addEventListener("change", callback);
  return () => media.removeEventListener("change", callback);
}

/** Celular (em pé ou deitado). No servidor, falso. */
export function useIsMobile() {
  return useSyncExternalStore(subscribe, () => window.matchMedia(QUERY).matches, () => false);
}
