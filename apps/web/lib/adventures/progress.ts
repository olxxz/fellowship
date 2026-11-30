"use client";

import type { AdventureDamage, AdventureState } from "@fellowship/core";

// Progresso das aventuras neste aparelho (localStorage; pode falhar em aba anônima: tudo tem padrão).
// Depois vai para a conta, para continuar em outro aparelho.

export type AdventureCheck = { roll: number; bonus: number; total: number; cd: number; ok: boolean; stat: string };
export interface AdventureSave {
  state: AdventureState;
  check: AdventureCheck | null;
  /** Danos rolados na última escolha (para mostrar quanto perdeu). */
  danos?: AdventureDamage[];
}
/** Tudo o que a pessoa já descobriu em todas as partidas (para a árvore de escolhas). */
export interface AdventureMap {
  cenas: string[];
  /** "de>para" de cada caminho já percorrido. */
  arestas: string[];
}

const SAVE = (id: string) => `fellowship:aventura:${id}`;
const MAP = (id: string) => `fellowship:aventura-mapa:${id}`;
const EVENT = "fellowship:aventura";
let version = 0;

function read<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function write(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // sem armazenamento: vale só nesta visita
  }
}

export const loadSave = (id: string) => read<AdventureSave>(SAVE(id));
export const loadMap = (id: string): AdventureMap => read<AdventureMap>(MAP(id)) ?? { cenas: [], arestas: [] };

/** Salva a partida e soma ao mapa o que foi descoberto. */
export function storeSave(id: string, save: AdventureSave) {
  write(SAVE(id), save);
  const map = loadMap(id);
  const cenas = new Set(map.cenas);
  const arestas = new Set(map.arestas);
  save.state.caminho.forEach((c, i) => {
    cenas.add(c);
    if (i > 0) arestas.add(`${save.state.caminho[i - 1]}>${c}`);
  });
  write(MAP(id), { cenas: [...cenas], arestas: [...arestas] });
  version++;
  window.dispatchEvent(new Event(EVENT));
}

const PLAYED = (id: string) => `fellowship:aventura-jogada:${id}`;
export type PlayedEnding = "vitoria" | "parcial" | "derrota";

/** Chegou a um final: a história entra em "Jogadas" (fica guardado o melhor final alcançado). */
export function markPlayed(id: string, fim: PlayedEnding) {
  const rank = { derrota: 0, parcial: 1, vitoria: 2 };
  const prev = read<{ fim: PlayedEnding }>(PLAYED(id));
  if (prev && rank[prev.fim] >= rank[fim]) return;
  write(PLAYED(id), { fim, em: new Date().toISOString() });
}

/** "id:final" das histórias já terminadas, separados por vírgula (estável, para useSyncExternalStore). */
export function playedIds(): string {
  try {
    return Object.keys(localStorage)
      .filter((k) => k.startsWith("fellowship:aventura-jogada:"))
      .map((k) => `${k.slice("fellowship:aventura-jogada:".length)}:${read<{ fim: string }>(k)?.fim ?? "parcial"}`)
      .sort()
      .join(",");
  } catch {
    return "";
  }
}

/** Ids das aventuras começadas (para a barra de Cenários). */
export function startedIds(): string {
  try {
    return Object.keys(localStorage)
      .filter((k) => k.startsWith("fellowship:aventura:"))
      .map((k) => k.slice("fellowship:aventura:".length))
      .sort()
      .join(",");
  } catch {
    return "";
  }
}

export function subscribeAdventures(cb: () => void) {
  window.addEventListener(EVENT, cb);
  window.addEventListener("storage", cb);
  return () => {
    window.removeEventListener(EVENT, cb);
    window.removeEventListener("storage", cb);
  };
}

/** Muda a cada gravação: para useSyncExternalStore reler mapa e partida. */
export const adventuresVersion = () => version;
