"use client";

import { Icon, type IconName } from "@fellowship/ui";
import Link from "next/link";
import { DICE_STYLES } from "@/lib/dice3d";
import { usePref } from "@/lib/prefs";
import { applyTheme, type ThemeChoice } from "@/lib/theme";
import styles from "./Settings.module.sass";

const OPTIONS: Array<[ThemeChoice, string, IconName]> = [
  ["dark", "Escuro", "moon"],
  ["light", "Claro", "sun"],
  ["system", "Seguir o sistema", "screen"],
];

/** Tema do app (salvo neste aparelho). Aplicar recarrega o app inteiro, para a barra do navegador acompanhar. */
export function AppearanceSettings() {
  const [theme, setTheme] = usePref<ThemeChoice>("tema", "system");
  const [dice, setDice] = usePref<string>("dados", "classico");
  return (
    <>
      <div className={styles.field} role="radiogroup" aria-label="Tema">
        {OPTIONS.map(([value, label, icon]) => (
          <label key={value} className={styles.switchRow}>
            <input
              type="radio"
              name="tema"
              checked={theme === value}
              onChange={() => {
                setTheme(value);
                applyTheme(value);
                setTimeout(() => window.location.reload(), 120);
              }}
            />
            <span className={styles.label} style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
              <Icon name={icon} size={18} /> {label}
            </span>
          </label>
        ))}
      </div>
      <div className={styles.field} role="radiogroup" aria-label="Estilo dos dados">
        <span className={styles.label}>Dados</span>
        {DICE_STYLES.filter((d) => d.status === "pronto").map((d) => (
          <label key={d.id} className={styles.switchRow}>
            <input type="radio" name="dados" checked={dice === d.id} onChange={() => setDice(d.id)} />
            <span className={styles.label}>
              {d.nome} <span className={styles.help}>{d.descricao}</span>
            </span>
          </label>
        ))}
        <Link href="/dados" className={styles.help}>
          Ver todos os estilos, protótipos e ideias
        </Link>
      </div>
    </>
  );
}
