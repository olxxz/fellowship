"use client";

import type { CSSProperties } from "react";
import type { Appearance, IconRef } from "@/lib/sheets/ficha/model";
import { maskOf } from "./shapes";
import styles from "./Meter.module.sass";

/** Uma forma pintada até `fill` (0 a 1). `vertical`: enche de baixo para cima; senão, da esquerda. */
export function ShapeIcon({ icon, fill, vertical, size, className }: { icon: IconRef; fill: number; vertical?: boolean; size?: number; className?: string }) {
  const f = Math.max(0, Math.min(1, fill));
  const style = { ["--mask" as string]: maskOf(icon), ...(size ? { width: size, height: size } : {}) } as CSSProperties;
  const clip = vertical ? `inset(${(1 - f) * 100}% 0 0 0)` : `inset(0 ${(1 - f) * 100}% 0 0)`;
  return (
    <span className={`${styles.shape} ${className ?? ""}`} style={style} aria-hidden="true">
      <span className={styles.shapeFill} style={{ clipPath: clip }} />
    </span>
  );
}

const MAX_ICONS = 60;

/**
 * Valor de um recurso, trilha ou contador desenhado do jeito escolhido: barra, ícones (um por ponto, ou por
 * `porIcone`), um ícone que enche, ou nada (só o número, que quem chama mostra). Com `onSet`, tocar num ícone (ou
 * num segmento da barra discreta) marca até ali; tocar no último marcado desmarca ele.
 */
export function Meter({ value, max, color, appearance, label, onSet, discrete }: { value: number; max: number; color: string; appearance: Appearance; label: string; onSet?: (v: number) => void; discrete?: boolean }) {
  const style = { ["--meter" as string]: color } as CSSProperties;
  const pct = max > 0 ? Math.max(0, Math.min(1, value / max)) : 0;

  if (appearance.tipo === "numero") return null;

  if (appearance.tipo === "enche")
    return (
      <span className={styles.fillOne} style={style} role="img" aria-label={`${label}: ${value} de ${max}`}>
        <ShapeIcon icon={appearance.icone} fill={pct} vertical className={styles.big} />
      </span>
    );

  if (appearance.tipo === "icones" && max > 0) {
    const per = appearance.porIcone && appearance.porIcone > 0 ? appearance.porIcone : 1;
    const count = Math.min(MAX_ICONS, Math.ceil(max / per));
    const toggle = (i: number) => {
      const target = Math.min(max, (i + 1) * per);
      // Tocar no último ícone cheio esvazia ele; em qualquer outro, enche até ali.
      const isLast = value >= target && (target >= max || value < target + per);
      onSet?.(isLast ? i * per : target);
    };
    return (
      <span className={styles.icons} style={style} role={onSet ? "group" : "img"} aria-label={`${label}: ${value} de ${max}`}>
        {Array.from({ length: count }, (_, i) => {
          const fill = (value - i * per) / Math.min(per, max - i * per);
          const icon = <ShapeIcon icon={appearance.icone} fill={fill} />;
          return onSet ? (
            <button key={i} type="button" className={styles.iconButton} aria-label={`${label}: marcar ${Math.min(max, (i + 1) * per)}`} aria-pressed={fill >= 1} onClick={() => toggle(i)}>
              {icon}
            </button>
          ) : (
            <span key={i} className={styles.iconButton}>
              {icon}
            </span>
          );
        })}
      </span>
    );
  }

  // Barra. Discreta (trilha, contador pequeno): segmentos tocáveis.
  if (discrete && max > 0 && max <= 30)
    return (
      <span className={styles.segments} style={style} role={onSet ? "group" : "img"} aria-label={`${label}: ${value} de ${max}`}>
        {Array.from({ length: max }, (_, i) =>
          onSet ? (
            <button key={i} type="button" className={styles.segment} data-on={i < value ? "" : undefined} aria-label={`${label}: marcar ${i + 1}`} onClick={() => onSet(value === i + 1 ? i : i + 1)} />
          ) : (
            <span key={i} className={styles.segment} data-on={i < value ? "" : undefined} />
          ),
        )}
      </span>
    );

  return (
    <span className={styles.bar} style={style} role="img" aria-label={`${label}: ${value} de ${max}`}>
      <span style={{ width: `${pct * 100}%` }} />
    </span>
  );
}
