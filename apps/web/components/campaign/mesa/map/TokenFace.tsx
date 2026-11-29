"use client";

import { Icon, cx, type IconName } from "@fellowship/ui";
import styles from "./MapBoard.module.sass";

export interface FaceLook {
  kind: "ficha" | "objeto";
  label: string;
  color: string;
  image_url: string | null;
  icon: string | null;
  fill: string | null;
  icon_color: string | null;
  icon_fill: boolean;
}

/**
 * Rosto da ficha (redonda) ou do objeto (quadrado arredondado): imagem, símbolo ou inicial, centralizados.
 * Tamanhos em px a partir do lado (`px`), para ficar nítido e quadrado em qualquer zoom.
 */
export function TokenFace({ look, px, portrait }: { look: FaceLook; px: number; portrait?: string | null }) {
  const img = look.image_url ?? portrait ?? null;
  const object = look.kind === "objeto";
  if (object && look.image_url) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img className={styles.objectImage} src={look.image_url} alt="" draggable={false} />;
  }
  const bare = look.fill === "none";
  const bw = bare ? 0 : Math.max(2, Math.round(px * (object ? 0.06 : 0.07)));
  return (
    <span
      className={cx(styles.face, object && styles.faceSquare, bare && styles.faceBare)}
      style={{
        ["--token-color" as string]: look.color,
        ["--bw" as string]: `${bw}px`,
        ...(look.fill && !bare ? { ["--fill" as string]: look.fill } : {}),
        ...(look.icon_color ? { ["--fg" as string]: look.icon_color } : {}),
        ...(img ? { backgroundImage: `url("${img}")` } : {}),
      }}
    >
      {!img &&
        (look.icon ? (
          <Icon name={look.icon as IconName} size={Math.max(8, Math.round(px * (bare ? 0.8 : 0.52)))} fill={look.icon_fill ? "currentColor" : "none"} className={styles.faceIcon} />
        ) : (
          <span className={styles.initial} style={{ fontSize: Math.max(8, Math.round(px * 0.46)) }}>
            {look.label.charAt(0).toUpperCase() || "?"}
          </span>
        ))}
    </span>
  );
}
