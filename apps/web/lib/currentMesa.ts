"use client";

import { useSyncExternalStore } from "react";

// A Mesa em que a pessoa está jogando (mesmo fora da voz), para o painel da conta mostrar e voltar com um clique.
// Fica no navegador (sessionStorage: some ao fechar a aba).

export interface CurrentMesa {
  spaceId: string;
  campaignId: string;
  name: string;
  session: number;
  color: string;
  voiceChannelId: string | null;
}

const KEY = "fellowship:mesa-atual";
const listeners = new Set<() => void>();
let cache: { raw: string | null; value: CurrentMesa | null } = { raw: null, value: null };

function read(): CurrentMesa | null {
  try {
    const raw = sessionStorage.getItem(KEY);
    if (raw !== cache.raw) cache = { raw, value: raw ? (JSON.parse(raw) as CurrentMesa) : null };
    return cache.value;
  } catch {
    return null;
  }
}

export function setCurrentMesa(mesa: CurrentMesa | null) {
  try {
    if (mesa) sessionStorage.setItem(KEY, JSON.stringify(mesa));
    else sessionStorage.removeItem(KEY);
  } catch {
    // sem armazenamento: o painel não mostra a Mesa
  }
  listeners.forEach((l) => l());
}

export function useCurrentMesa() {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    read,
    () => null,
  );
}
