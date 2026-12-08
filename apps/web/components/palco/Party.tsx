"use client";

import type { Character } from "@fellowship/db";
import styles from "./palco.module.sass";

/**
 * Os rostos do grupo no alto, à esquerda: um por personagem de jogador, com a vida no anel em volta (a cor do
 * personagem vai diminuindo como um relógio). Apagado: o jogador não está com a Mesa aberta. Em combate, a barra
 * de iniciativa toma o lugar destes rostos (na ordem dos turnos).
 */
export function Party({ characters, online, activeId, onPick }: { characters: Character[]; online: Set<string>; activeId: string | null; onPick: (c: Character) => void }) {
  if (!characters.length) return null;
  return (
    <ol className={styles.faces} aria-label="O grupo">
      {characters.map((c) => {
        const max = c.vida_max ?? null;
        const hp = max ? Math.max(0, Math.min(1, (c.vida_atual ?? max) / max)) : 1;
        const away = !!c.owner_id && !online.has(c.owner_id);
        return (
          <li key={c.id}>
            <button
              type="button"
              className={styles.face}
              data-active={activeId === c.id || undefined}
              data-down={max && hp <= 0 ? "" : undefined}
              data-away={away || undefined}
              style={{ ["--who" as string]: c.color, ["--hp" as string]: hp }}
              onClick={() => onPick(c)}
              title={`${c.name}${max ? ` · ${c.vida_atual ?? max}/${max}` : ""}${away ? " · fora da Mesa" : ""}`}
              aria-label={c.name}
            >
              {c.portrait_url ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img className={styles.faceImg} src={c.portrait_url} alt="" />
              ) : (
                <span className={styles.faceImg} aria-hidden="true">
                  {c.name.slice(0, 1).toUpperCase()}
                </span>
              )}
            </button>
          </li>
        );
      })}
    </ol>
  );
}
