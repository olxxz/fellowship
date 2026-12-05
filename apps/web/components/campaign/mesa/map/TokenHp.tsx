"use client";

import type { MapToken, MapTokenNotes, TokenHpVisibility } from "@fellowship/db";
import styles from "./MapBoard.module.sass";

/** Estados da vida que os jogadores veem quando o mestre escolhe "estado" (inimigos, em geral). */
export const HP_STATES = [
  { nome: "Ileso", tom: "ok", pct: 100 },
  { nome: "Ferido", tom: "mid", pct: 66 },
  { nome: "Muito ferido", tom: "low", pct: 33 },
  { nome: "Caído", tom: "down", pct: 0 },
] as const;

export const HP_VISIBILITY: Array<{ id: TokenHpVisibility | null; nome: string }> = [
  { id: null, nome: "Automático (personagens dos jogadores: números; o resto: só você)" },
  { id: "mestre", nome: "Só você" },
  { id: "estado", nome: "Estado (ileso, ferido, muito ferido, caído)" },
  { id: "barra", nome: "Barra, sem números" },
  { id: "numeros", nome: "Barra e números" },
];

const tone = (pct: number) => (pct <= 0 ? "down" : pct <= 30 ? "low" : pct <= 60 ? "mid" : "ok");

/**
 * Barrinha de vida embaixo do token. O mestre vê a vida de verdade (das notas); os outros, só o que o banco manda
 * conforme a escolha do mestre (porcentagem, números ou o estado). Sem vida para mostrar: nada.
 */
export function TokenHp({ token, note, isMaster, px }: { token: MapToken; note: MapTokenNotes | undefined; isMaster: boolean; px: number }) {
  let pct: number;
  let label: string;
  let state: (typeof HP_STATES)[number] | null = null;
  if (isMaster) {
    if (!note?.hp_max || note.hp_max <= 0) return null;
    const hp = note.hp ?? note.hp_max;
    pct = Math.max(0, Math.min(100, (100 * hp) / note.hp_max));
    label = `Vida ${hp} de ${note.hp_max}`;
  } else {
    const v = token.vida;
    if (!v) return null;
    if ("estado" in v) {
      state = HP_STATES[v.estado] ?? HP_STATES[0];
      pct = state.pct;
      label = state.nome;
    } else {
      pct = Math.max(0, Math.min(100, v.pct));
      label = v.atual != null && v.max != null ? `Vida ${v.atual} de ${v.max}` : `Vida ${Math.round(pct)}%`;
    }
  }
  return (
    <span className={styles.hp} style={{ height: Math.max(3, Math.round(px * 0.09)) }} role="img" aria-label={label} title={label} data-state={state ? "" : undefined}>
      <span style={{ width: `${state ? 100 : pct}%` }} data-tone={state ? state.tom : tone(pct)} />
    </span>
  );
}
