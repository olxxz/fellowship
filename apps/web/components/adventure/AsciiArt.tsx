import type { ReactNode } from "react";
import styles from "./Adventure.module.sass";

/**
 * Arte em texto com duas camadas: a segunda (mesmo tamanho, "1"/"0") pinta os contornos na cor forte e o resto na
 * suave. A letra encolhe para a arte caber inteira na largura.
 */
export function AsciiArt({ art, layers, size = "scene" }: { art: string; layers?: string; size?: "scene" | "cover" | "mini" }) {
  const lines = art.split("\n");
  const marks = layers?.split("\n");
  const cols = Math.max(20, ...lines.map((l) => l.length));
  const body: ReactNode[] = lines.map((line, r) => {
    const m = marks?.[r];
    if (!m) return line + "\n";
    const runs: ReactNode[] = [];
    let start = 0;
    for (let c = 1; c <= line.length; c++) {
      if (c === line.length || m[c] !== m[start]) {
        const text = line.slice(start, c);
        runs.push(m[start] === "1" ? <b key={c}>{text}</b> : text);
        start = c;
      }
    }
    return [...runs, "\n"];
  });
  return (
    <div className={styles.artFit}>
      <pre className={`${styles.ascii} ${styles[`ascii_${size}`]} ${layers ? "" : styles.asciiMono}`} aria-hidden="true" style={{ ["--cols" as string]: cols }}>
        {body}
      </pre>
    </div>
  );
}
