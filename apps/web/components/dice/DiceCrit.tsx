import styles from "./Dice.module.sass";

/**
 * Efeito do crítico por cima da mesa de dados, só no resultado e sem movimento: no 20 natural um brilho dourado
 * acende e apaga; no 1 natural aparece uma rachadura que some. Mude `id` para repetir.
 */
export function DiceCrit({ kind, id }: { kind: "sucesso" | "falha" | null; id: number }) {
  if (!kind) return null;
  return kind === "sucesso" ? (
    <div key={id} className={styles.critGlow} aria-hidden="true" />
  ) : (
    <svg key={id} className={styles.critCrack} viewBox="0 0 400 250" preserveAspectRatio="none" aria-hidden="true">
      <path d="M200 0 L188 40 L210 70 L182 112 L204 140 L176 190 L196 250" />
      <path d="M188 40 L150 52 L120 44" />
      <path d="M210 70 L248 84 L270 78" />
      <path d="M182 112 L140 126" />
      <path d="M204 140 L246 158 L262 176" />
      <path d="M176 190 L136 204" />
    </svg>
  );
}
