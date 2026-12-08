"use client";

import styles from "./palco.module.sass";

/**
 * A cena sem mapa: a imagem que o mestre escolheu, ocupando a tela, passeando devagar de um lado para o outro
 * (só desliza, nunca aproxima), com o nome do lugar embaixo. Sem imagem, um fundo escuro com o nome.
 * O clima (chuva, neve…) e a vinheta vêm por cima, no PalcoRoom, e valem também para o mapa.
 */
export function SceneBackdrop({ url, name, subtitle }: { url: string | null; name: string; subtitle?: string | null }) {
  return (
    <div className={styles.backdrop}>
      {url && <div className={styles.backdropImage} style={{ backgroundImage: `url("${url}")` }} aria-hidden="true" />}
      <div className={styles.backdropTitle}>
        {subtitle && <span className={styles.backdropSub}>{subtitle}</span>}
        <span className={styles.backdropName}>{name}</span>
      </div>
    </div>
  );
}
