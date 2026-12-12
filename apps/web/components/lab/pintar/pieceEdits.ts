// Os ajustes do editor de volumes (por peça e estado), guardados no navegador: { "peça:estado": ajuste }. O editor de
// mapas e o catálogo de peças da Forja leem e gravam o mesmo lugar. Na Forja com banco, irão junto com a peça.

import { setPieceEdit, type PieceEdit } from "@/lib/map/paint/catalog";

const EDITS_KEY = "lab:pintar:pecas:v1";

export function loadEdits(): Record<string, PieceEdit> {
  try {
    return JSON.parse(localStorage.getItem(EDITS_KEY) ?? "{}") as Record<string, PieceEdit>;
  } catch {
    return {};
  }
}

/** Põe os ajustes guardados no catálogo (antes de o mapa abrir ou de o catálogo aparecer). */
export function applyStoredEdits() {
  for (const [key, edit] of Object.entries(loadEdits())) {
    const [asset, state] = key.split(":");
    if (asset && state) setPieceEdit(asset, state, edit);
  }
}

/** Grava (ou tira, com null) o ajuste de uma peça num estado, no catálogo e no navegador. */
export function storeEdit(asset: string, state: string, edit: PieceEdit | null) {
  setPieceEdit(asset, state, edit);
  const all = loadEdits();
  const key = `${asset}:${state}`;
  if (edit) all[key] = edit;
  else delete all[key];
  try {
    localStorage.setItem(EDITS_KEY, JSON.stringify(all));
  } catch {
    // Sem espaço ou bloqueado: vale só até fechar a página.
  }
}
