"use client";

import Link from "next/link";
import { useSyncExternalStore } from "react";
import { adventureById } from "@/lib/adventures";
import { asset } from "@/lib/adventures/asset";
import { playedIds, subscribeAdventures } from "@/lib/adventures/progress";
import styles from "./Adventure.module.sass";

const ENDING: Record<string, string> = { vitoria: "Final verdadeiro", parcial: "Final parcial", derrota: "Derrota" };

/** Histórias já terminadas neste aparelho, com o melhor final alcançado. Dá para abrir e jogar de novo. */
export function PlayedAdventures({ hrefBase = "/a" }: { hrefBase?: string }) {
  const played = useSyncExternalStore(subscribeAdventures, playedIds, () => "");
  const list = played
    .split(",")
    .filter(Boolean)
    .map((entry) => {
      const [id, fim] = entry.split(":");
      const a = adventureById(id!);
      return a ? { a, fim: fim ?? "parcial" } : null;
    })
    .filter((x) => !!x);
  if (!list.length) return null;
  return (
    <section className={styles.played} aria-label="Jogadas">
      <h2 className={styles.sagaName}>Jogadas</h2>
      <ul className={styles.playedList}>
        {list.map(({ a, fim }) => (
          <li key={a.id}>
            <Link href={`${hrefBase}/${a.id}`} className={styles.playedItem} style={{ ["--card-color" as string]: a.cor }}>
              <span className={styles.playedIcon} style={a.icone ? { backgroundImage: `url("${asset(a.icone)}")` } : undefined}>
                {!a.icone && a.sigla}
              </span>
              <span className={styles.playedText}>
                <strong>{a.titulo}</strong>
                <span data-fim={fim}>{ENDING[fim] ?? "Terminada"}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
